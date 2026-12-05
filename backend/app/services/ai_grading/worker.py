"""Poll committed responses, reserve spend, then evaluate off the request path.

No HTTP route invokes this worker. A single PostgreSQL session advisory lock
serializes dispatch across cooperating worker processes. A reservation and
claim commit before any network I/O. An interrupted claim is never retried.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import and_, exists, func, or_, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlmodel import Session, select

from app.models import (
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    QuestionVersion,
    RubricCriterion,
    ShortAnswerAiDispatch,
    ShortAnswerAiEvaluation,
    TextAnswerKey,
)

from .limits import (
    INPUT_TOKEN_ALLOWANCE,
    RESERVATION_MICRO_USD,
    dispatch_decision,
    utc_windows,
)
from .persistence import (
    claim_evaluation,
    complete_evaluation,
    mark_unavailable,
    reserve_evaluation,
)
from .provider import OpenAIProvider, ProviderConfig, payload
from .schemas import EvaluationUnavailableError, prepare_input

if TYPE_CHECKING:
    import httpx
    from sqlalchemy.engine import Engine

# Stable application-specific key; lock is scoped to the database/session.
LOCK_KEY = 194222001


def candidate_statement(start_at: datetime):
    response = ExamResponse
    dispatched = exists().where(
        ShortAnswerAiDispatch.attempt_id == response.attempt_id,
        ShortAnswerAiDispatch.question_version_id == response.question_version_id,
    )
    evaluated = exists().where(
        ShortAnswerAiEvaluation.attempt_id == response.attempt_id,
        ShortAnswerAiEvaluation.question_version_id == response.question_version_id,
    )
    final_grade = exists().where(
        ExamQuestionGrade.attempt_id == response.attempt_id,
        ExamQuestionGrade.question_version_id == response.question_version_id,
        ExamQuestionGrade.outcome == "manually_graded",
    )
    return (
        select(response, ExamAttempt, ExamAttemptQuestion, QuestionVersion)
        .select_from(response)
        .join(ExamAttempt, ExamAttempt.id == response.attempt_id)
        .join(
            ExamAttemptQuestion,
            and_(
                ExamAttemptQuestion.attempt_id == response.attempt_id,
                ExamAttemptQuestion.question_version_id == response.question_version_id,
                ExamAttemptQuestion.question_id == response.question_id,
            ),
        )
        .join(QuestionVersion, QuestionVersion.id == response.question_version_id)
        .where(
            response.is_submitted.is_(True),
            response.question_submitted_at >= start_at,
            QuestionVersion.question_type == "short_answer",
            QuestionVersion.ai_assistance_enabled.is_(True),
            QuestionVersion.review_status == "approved",
            or_(
                ExamAttempt.status == "submitted",
                and_(
                    ExamAttempt.status == "in_progress",
                    ExamAttempt.feedback_mode == "immediate",
                ),
            ),
            ~dispatched,
            ~evaluated,
            ~final_grade,
        )
        .order_by(response.question_submitted_at, response.id)
        .limit(1)
    )


def _usage(session: Session, now: datetime, learner_id) -> dict:
    minute, day, month, _ = utc_windows(now)
    ledger = ShortAnswerAiDispatch
    statement = select(
        func.count().filter(ledger.dispatched_at >= minute),
        func.count().filter(ledger.dispatched_at >= day),
        func.count().filter(
            ledger.dispatched_at >= day, ledger.learner_id == learner_id
        ),
        func.coalesce(func.sum(ledger.reserved_microusd), 0),
    ).where(ledger.dispatched_at >= month, ledger.reserved_microusd > 0)
    counts = session.exec(statement).one()
    return dict(
        minute_count=counts[0],
        daily_count=counts[1],
        learner_count=counts[2],
        monthly_reserved=counts[3],
    )


def _record(session: Session, attempt_id, version_id, learner_id, now, cost) -> bool:
    table = ShortAnswerAiDispatch.__table__
    statement = (
        insert(table)
        .values(
            attempt_id=attempt_id,
            question_version_id=version_id,
            learner_id=learner_id,
            dispatched_at=now,
            reserved_microusd=cost,
        )
        .on_conflict_do_nothing()
        .returning(table.c.attempt_id)
    )
    return session.execute(statement).scalar_one_or_none() is not None


def _recover_interrupted(session: Session, now: datetime) -> None:
    # Called only with the global session lock. No previous cooperative worker
    # can still own it. Retain its spend reservation and never repeat its call.
    table = ShortAnswerAiEvaluation.__table__
    session.execute(
        update(table)
        .where(table.c.status == "processing")
        .values(status="unavailable", claim_token=None, completed_at=now)
    )
    session.commit()


def process_one(
    session: Session,
    *,
    config: ProviderConfig,
    start_at: datetime,
    transport: httpx.BaseTransport | None = None,
) -> str:
    """Requires the caller to own LOCK_KEY for the entire operation."""
    if not config.enabled or not config.api_key.strip():
        return "disabled"
    now = session.execute(text("SELECT clock_timestamp()")).scalar_one().astimezone(UTC)
    _recover_interrupted(session, now)
    candidate = session.exec(candidate_statement(start_at)).first()
    if candidate is None:
        return "idle"
    response, attempt, pinned, version = candidate
    attempt_id, version_id, learner_id = attempt.id, version.id, attempt.user_id
    decision = dispatch_decision(now=now, **_usage(session, now, learner_id))
    if decision == "delay":
        return "delayed"

    def skip() -> str:
        _record(session, attempt_id, version_id, learner_id, now, 0)
        session.commit()
        return "skipped"

    if decision == "skip":
        return skip()
    keys = session.exec(
        select(TextAnswerKey).where(TextAnswerKey.question_version_id == version_id)
    ).all()
    if len(keys) != 1:
        return skip()
    answer_key = keys[0]
    criteria = session.exec(
        select(RubricCriterion).where(RubricCriterion.question_version_id == version_id)
    ).all()
    records = dict(
        response=response,
        pinned=pinned,
        version=version,
        answer_key=answer_key,
        criteria=criteria,
    )
    try:
        prepared = prepare_input(**records)
        # Conservative estimate: count every serialized byte plus framing margin.
        # Provider tokenization/accounting is not under our control.
        if (
            len(json.dumps(payload(prepared), ensure_ascii=True).encode("utf-8")) + 1024
            > INPUT_TOKEN_ALLOWANCE
        ):
            return skip()
        if not reserve_evaluation(session, **records):
            session.rollback()
            return "skipped"
    except EvaluationUnavailableError:
        return skip()
    token = claim_evaluation(session, attempt_id, version_id)
    if token is None or not _record(
        session, attempt_id, version_id, learner_id, now, RESERVATION_MICRO_USD
    ):
        session.rollback()
        return "skipped"
    # Critical boundary: no provider call before the claim AND budget commit.
    session.commit()
    try:
        result = OpenAIProvider(config, transport=transport).evaluate(prepared)
        if result.input_tokens > INPUT_TOKEN_ALLOWANCE:
            raise EvaluationUnavailableError("input_usage_exceeded")
        if complete_evaluation(
            session,
            attempt_id=attempt_id,
            version_id=version_id,
            token=token,
            prepared=prepared,
            result=result,
        ):
            session.commit()
            return "ready"
    except EvaluationUnavailableError:
        pass
    mark_unavailable(session, attempt_id, version_id, token)
    session.commit()
    return "unavailable"


def tick(
    engine: Engine,
    *,
    config: ProviderConfig,
    start_at: datetime,
    transport: httpx.BaseTransport | None = None,
) -> str:
    if not config.enabled or not config.api_key.strip():
        return "disabled"
    # Detach the physical connection from the pool: closing it releases the
    # session lock even on an exception. Never return a locked connection.
    with engine.connect() as connection:
        connection.detach()
        acquired = connection.execute(
            text("SELECT pg_try_advisory_lock(:key)"), {"key": LOCK_KEY}
        ).scalar_one()
        connection.commit()
        if not acquired:
            return "busy"
        with Session(bind=connection) as session:
            return process_one(
                session, config=config, start_at=start_at, transport=transport
            )
