"""Transaction-scoped persistence only; no network, authorization or grade writes.

Only the future authorized orchestrator may call these helpers. It must reserve
budget before committing a claim and must never dispatch a lost claim. No
helper commits, retries, or exposes the private row to a learner.
"""

from __future__ import annotations

import hashlib
import re
from datetime import UTC, datetime
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import update
from sqlalchemy.dialects.postgresql import insert

from app.models.ai_evaluation import ShortAnswerAiEvaluation

from .provider import MODEL, OUTPUT_LIMIT, PROMPT_VERSION
from .schemas import (
    EvaluationUnavailableError,
    prepare_input,
    validate_feedback,
)

if TYPE_CHECKING:
    from sqlmodel import Session

    from app.models.exam_attempt_question import ExamAttemptQuestion
    from app.models.exam_response import ExamResponse
    from app.models.question_version import QuestionVersion
    from app.models.rubric_criterion import RubricCriterion
    from app.models.text_answer_key import TextAnswerKey

    from .schemas import EvaluationInput, ProvisionalEvaluation


def _digest(prepared: EvaluationInput) -> str:
    return hashlib.sha256(prepared.as_json().encode("utf-8")).hexdigest()


def reserve_evaluation(
    session: Session,
    *,
    response: ExamResponse,
    pinned: ExamAttemptQuestion,
    version: QuestionVersion,
    answer_key: TextAnswerKey,
    criteria: list[RubricCriterion],
) -> bool:
    """Insert exactly one pending row; repeat requests never replace history."""
    prepared = prepare_input(response, pinned, version, answer_key, criteria)
    table = ShortAnswerAiEvaluation.__table__
    statement = (
        insert(table)
        .values(
            attempt_id=response.attempt_id,
            question_version_id=version.id,
            status="pending",
            rubric_snapshot=[
                {"position": c.position, "max_points": c.points}
                for c in prepared.criteria
            ],
            max_points=answer_key.max_points,
            input_digest=_digest(prepared),
            provider="openai",
            requested_model=MODEL,
            prompt_version=PROMPT_VERSION,
        )
        .on_conflict_do_nothing(index_elements=["attempt_id", "question_version_id"])
        .returning(table.c.attempt_id)
    )
    return session.execute(statement).scalar_one_or_none() is not None


def claim_evaluation(
    session: Session, attempt_id: UUID, version_id: UUID
) -> UUID | None:
    """Single-winner transition. A claim alone is NOT permission to call AI."""
    table = ShortAnswerAiEvaluation.__table__
    token = uuid4()
    statement = (
        update(table)
        .where(
            table.c.attempt_id == attempt_id,
            table.c.question_version_id == version_id,
            table.c.status == "pending",
        )
        .values(status="processing", claim_token=token, claimed_at=datetime.now(UTC))
        .returning(table.c.claim_token)
    )
    return session.execute(statement).scalar_one_or_none()


def _claimed_update(attempt_id: UUID, version_id: UUID, token: UUID):
    table = ShortAnswerAiEvaluation.__table__
    return update(table).where(
        table.c.attempt_id == attempt_id,
        table.c.question_version_id == version_id,
        table.c.status == "processing",
        table.c.claim_token == token,
    )


def complete_evaluation(
    session: Session,
    *,
    attempt_id: UUID,
    version_id: UUID,
    token: UUID,
    prepared: EvaluationInput,
    result: ProvisionalEvaluation,
) -> bool:
    """Revalidate output and only publish against the reserved immutable input."""
    points, strengths, improvements = validate_feedback(
        {
            "points": list(result.points),
            "strengths": result.strengths,
            "improvements": result.improvements,
            "needs_manual_review": False,
        },
        prepared,
    )
    if (
        not isinstance(result.model, str)
        or not re.fullmatch(r"gpt-6-luna(?:-\d{4}-\d{2}-\d{2})?", result.model)
        or type(result.input_tokens) is not int
        or result.input_tokens <= 0
        or type(result.output_tokens) is not int
        or not 0 < result.output_tokens <= OUTPUT_LIMIT
    ):
        raise EvaluationUnavailableError("invalid_provider_output")
    table = ShortAnswerAiEvaluation.__table__
    statement = (
        _claimed_update(attempt_id, version_id, token)
        .where(
            table.c.input_digest == _digest(prepared),
            table.c.requested_model == MODEL,
            table.c.prompt_version == PROMPT_VERSION,
            table.c.max_points == sum(c.points for c in prepared.criteria),
        )
        .values(
            status="ready",
            claim_token=None,
            completed_at=datetime.now(UTC),
            model=result.model,
            provisional_score=sum(points),
            criterion_points=list(points),
            strengths=strengths,
            improvements=improvements,
            input_tokens=result.input_tokens,
            output_tokens=result.output_tokens,
        )
        .returning(table.c.attempt_id)
    )
    return session.execute(statement).scalar_one_or_none() is not None


def mark_unavailable(
    session: Session, attempt_id: UUID, version_id: UUID, token: UUID
) -> bool:
    """Terminal fallback; deliberately retain no raw provider error or score."""
    table = ShortAnswerAiEvaluation.__table__
    statement = (
        _claimed_update(attempt_id, version_id, token)
        .values(status="unavailable", claim_token=None, completed_at=datetime.now(UTC))
        .returning(table.c.attempt_id)
    )
    return session.execute(statement).scalar_one_or_none() is not None
