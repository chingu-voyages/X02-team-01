"""Read-only learner and permissioned reviewer feedback; never invoke AI."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlmodel import Session

from app.api.deps import (
    get_authenticated_subject,
    require_contributor_or_administrator,
)
from app.db.session import get_session
from app.models import ExamAttempt, User
from app.schemas.ai_feedback import GuidanceAiFeedbackOut, ReviewerAiFeedbackOut
from app.services.admin_user_service import can_grade_response_type
from app.services.ai_grading.feedback import (
    FeedbackNotFoundError,
    read_feedback,
    reviewer_pin,
)
from app.services.exam_attempt_service import (
    AttemptQuestionNotFoundError,
    ExamAttemptService,
)

router = APIRouter()


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="Feedback not found")


def _guidance(result: ReviewerAiFeedbackOut) -> GuidanceAiFeedbackOut:
    return GuidanceAiFeedbackOut(state=result.state, improvements=result.improvements)


@router.get(
    "/exams/{attempt_id}/responses/{question_id}/ai-feedback",
    response_model=GuidanceAiFeedbackOut,
    response_model_exclude_none=True,
)
def learner_ai_feedback(
    attempt_id: UUID,
    question_id: UUID,
    response: Response,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    session: Annotated[Session, Depends(get_session)],
) -> GuidanceAiFeedbackOut:
    response.headers["Cache-Control"] = "private, no-store"
    try:
        learner_id = UUID(subject)
    except (ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(
            status_code=401, detail="Invalid authentication subject"
        ) from exc
    attempt = session.get(ExamAttempt, attempt_id)
    if attempt is None or attempt.user_id != learner_id:
        raise _not_found()
    try:
        pinned = ExamAttemptService(session).resolve_question(attempt_id, question_id)
        result = read_feedback(session, attempt=attempt, pinned=pinned)
        return _guidance(result)
    except (AttemptQuestionNotFoundError, FeedbackNotFoundError) as exc:
        raise _not_found() from exc


@router.get(
    "/admin/grading/responses/{attempt_id}/{question_version_id}/ai-feedback",
    response_model=ReviewerAiFeedbackOut | GuidanceAiFeedbackOut,
    response_model_exclude_none=True,
)
def reviewer_ai_feedback(
    attempt_id: UUID,
    question_version_id: UUID,
    response: Response,
    actor: Annotated[User, Depends(require_contributor_or_administrator)],
    session: Annotated[Session, Depends(get_session)],
) -> ReviewerAiFeedbackOut | GuidanceAiFeedbackOut:
    response.headers["Cache-Control"] = "private, no-store"
    # Same live DB-backed permission as the existing manual grading routes.
    if not can_grade_response_type(actor, "short_answer"):
        raise HTTPException(
            status_code=403,
            detail={
                "code": "GRADING_PERMISSION_DENIED",
                "message": "You do not have permission to review this response type",
            },
        )
    attempt = session.get(ExamAttempt, attempt_id)
    if attempt is None:
        raise _not_found()
    try:
        pinned = reviewer_pin(session, attempt_id, question_version_id)
        is_admin = actor.role == "administrator"
        result = read_feedback(
            session, attempt=attempt, pinned=pinned, reviewer=is_admin
        )
        return result if is_admin else _guidance(result)
    except FeedbackNotFoundError as exc:
        raise _not_found() from exc
