"""Read-only feedback projection. No provider, queue, ledger, or grade writes."""

import hashlib
import os
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import and_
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
from app.schemas.ai_feedback import AiCriterionOut, ReviewerAiFeedbackOut
from app.services.exam_attempt_service import feedback_permitted

from .limits import parse_start_at
from .schemas import EvaluationUnavailableError, prepare_input, validate_feedback


class FeedbackNotFoundError(LookupError):
    """No matching short answer; no details disclosed."""


def _state(state):
    return ReviewerAiFeedbackOut(state=state)


def _activation() -> datetime | None:
    # Web service needs the flag and watermark only, never the provider key.
    if os.environ.get("AI_SHORT_ANSWER_ENABLED", "").strip().lower() != "true":
        return None
    try:
        return parse_start_at(os.environ.get("AI_SHORT_ANSWER_START_AT", ""))
    except ValueError:
        return None


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _pending_state(
    session: Session, response: ExamResponse, *, has_dispatch: bool
) -> str:
    start_at = _activation()
    if (
        start_at is None
        or response.question_submitted_at is None
        or _utc(response.question_submitted_at) < start_at
    ):
        return "unavailable"
    if has_dispatch:
        # Includes terminal skips and interrupted/missing evaluation records.
        return "unavailable"
    final_grade = session.exec(
        select(ExamQuestionGrade.id).where(
            ExamQuestionGrade.attempt_id == response.attempt_id,
            ExamQuestionGrade.question_version_id == response.question_version_id,
            ExamQuestionGrade.outcome == "manually_graded",
        )
    ).first()
    return "pending" if final_grade is None else "unavailable"


def _ready_feedback(
    session: Session,
    response: ExamResponse,
    pinned: ExamAttemptQuestion,
    version: QuestionVersion,
    row: ShortAnswerAiEvaluation,
    *,
    reviewer: bool,
) -> ReviewerAiFeedbackOut:
    # Revalidate the trusted version and current input digest before exposing
    # saved output. Never return the key, rubric names or digest to callers.
    keys = session.exec(
        select(TextAnswerKey).where(TextAnswerKey.question_version_id == version.id)
    ).all()
    if len(keys) != 1:
        return _state("unavailable")
    criteria = session.exec(
        select(RubricCriterion).where(RubricCriterion.question_version_id == version.id)
    ).all()
    try:
        prepared = prepare_input(response, pinned, version, keys[0], list(criteria))
        snapshot = [
            {"position": c.position, "max_points": c.points} for c in prepared.criteria
        ]
        if (
            row.input_digest
            != hashlib.sha256(prepared.as_json().encode("utf-8")).hexdigest()
            or row.rubric_snapshot != snapshot
            or row.max_points != keys[0].max_points
        ):
            return _state("unavailable")
        points, strengths, improvements = validate_feedback(
            {
                "points": row.criterion_points,
                "strengths": row.strengths,
                "improvements": row.improvements,
                "needs_manual_review": False,
            },
            prepared,
        )
        if row.provisional_score != sum(points):
            return _state("unavailable")
    except EvaluationUnavailableError:
        return _state("unavailable")
    breakdown = (
        [
            AiCriterionOut(
                position=c.position, awarded_points=point, max_points=c.points
            )
            for c, point in zip(prepared.criteria, points, strict=True)
        ]
        if reviewer
        else None
    )
    return ReviewerAiFeedbackOut(
        state="ready",
        provisional_score=sum(points),
        max_points=row.max_points,
        strengths=strengths,
        improvements=improvements,
        criteria=breakdown,
    )


def read_feedback(
    session: Session,
    *,
    attempt: ExamAttempt,
    pinned: ExamAttemptQuestion,
    reviewer: bool = False,
) -> ReviewerAiFeedbackOut:
    """Caller MUST authorize ownership or short-answer reviewer permission first."""
    version = session.get(QuestionVersion, pinned.question_version_id)
    if (
        pinned.attempt_id != attempt.id
        or version is None
        or version.question_id != pinned.question_id
        or version.question_type != "short_answer"
    ):
        raise FeedbackNotFoundError("Feedback not found")
    stage = "final_results" if attempt.status == "submitted" else "per_question"
    if not feedback_permitted(attempt, stage):
        # Do not even read evaluation state, response content or the answer key.
        return _state("deferred")
    response = session.exec(
        select(ExamResponse).where(
            ExamResponse.attempt_id == attempt.id,
            ExamResponse.question_version_id == version.id,
            ExamResponse.question_id == pinned.question_id,
        )
    ).first()
    if response is None or response.is_submitted is not True:
        return _state("not_submitted")
    if version.review_status != "approved":
        return _state("unavailable")
    # The worker commits its evaluation and dispatch together. Read both in
    # one statement so READ COMMITTED cannot observe different snapshots
    # and mistake a concurrent claim for a terminal skip.
    snapshot = session.exec(
        select(ShortAnswerAiEvaluation, ShortAnswerAiDispatch.attempt_id)
        .select_from(ExamResponse)
        .outerjoin(
            ShortAnswerAiEvaluation,
            and_(
                ShortAnswerAiEvaluation.attempt_id == ExamResponse.attempt_id,
                ShortAnswerAiEvaluation.question_version_id
                == ExamResponse.question_version_id,
            ),
        )
        .outerjoin(
            ShortAnswerAiDispatch,
            and_(
                ShortAnswerAiDispatch.attempt_id == ExamResponse.attempt_id,
                ShortAnswerAiDispatch.question_version_id
                == ExamResponse.question_version_id,
            ),
        )
        .where(ExamResponse.id == response.id, ExamResponse.is_submitted.is_(True))
        .execution_options(populate_existing=True)
    ).first()
    if snapshot is None:
        return _state("not_submitted")
    row, dispatch_attempt_id = snapshot
    if row is None:
        return _state(
            _pending_state(
                session, response, has_dispatch=dispatch_attempt_id is not None
            )
        )
    if row.status == "ready":
        return _ready_feedback(
            session, response, pinned, version, row, reviewer=reviewer
        )
    if _activation() is None:
        return _state("unavailable")
    if row.status == "processing" and (
        row.claimed_at is None
        or datetime.now(UTC) - _utc(row.claimed_at) > timedelta(minutes=2)
    ):
        # Display-only fallback for a stopped worker; never requeue a claim.
        return _state("unavailable")
    if row.status in {"pending", "processing"}:
        return _state(row.status)
    return _state("unavailable")


def reviewer_pin(
    session: Session, attempt_id: UUID, question_version_id: UUID
) -> ExamAttemptQuestion:
    pinned = session.exec(
        select(ExamAttemptQuestion).where(
            ExamAttemptQuestion.attempt_id == attempt_id,
            ExamAttemptQuestion.question_version_id == question_version_id,
        )
    ).first()
    if pinned is None:
        raise FeedbackNotFoundError("Feedback not found")
    return pinned
