"""Authenticated learner exam endpoints (JHEP-29/32/34/35).

Route surface:
- POST   /exams                                — start a randomized exam
- GET    /exams/{attempt_id}                   — resume saved state
- PATCH  /exams/{attempt_id}/progress          — persist navigation position
- PUT    /exams/{attempt_id}/questions/{v_id}/flag — set/clear review flag
- PUT    /exams/{attempt_id}/responses/{v_id}  — save/clear one answer
- POST   /exams/{attempt_id}/responses/{v_id}/submit — lock + feedback
- POST   /exams/{attempt_id}/submit            — final submission + grading
- GET    /exams/{attempt_id}/results           — score + Pass/Fail
- GET    /exams/{attempt_id}/review            — completed question previews

Absent and foreign attempts always answer with an identical 404 body so
attempt ids cannot be probed. Correctness data never leaves the backend
for an in-progress attempt before the mode permits it (AC4).
"""

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlmodel import Session

from app.api.deps import get_authenticated_subject
from app.db.session import get_session
from app.schemas.exam import (
    ExamCreatedOut,
    ExamCreateRequest,
    ExamQuestionOut,
    ExamResumedOut,
    FinalSubmitOut,
    FinalSubmitRequest,
    ProgressSavedOut,
    ProgressUpdateRequest,
    QuestionFeedbackOut,
    QuestionFlagSavedOut,
    QuestionFlagUpdateRequest,
    ResponseBlockOut,
    ResponseSavedOut,
    ResponseSaveRequest,
    ResultsOut,
)
from app.schemas.exam_review import CompletedExamReviewOut
from app.services.exam_attempt_service import (
    AttemptAlreadySubmittedError,
    AttemptNotGradableError,
    AttemptQuestionNotFoundError,
    ExamAttemptService,
    InvalidResponseContentError,
    NoAnswerContentError,
    QuestionAlreadyLockedError,
    RecoveryRevisionConflictError,
)
from app.services.exam_review_service import completed_review_payload
from app.services.exam_service import (
    AttemptInProgressError,
    CategoryUnavailableError,
    CertificationNotFoundError,
    ExamAttemptNotFoundError,
    ExamService,
    InsufficientQuestionsError,
    InvalidCategoryError,
    InvalidQuestionCountError,
    LearnerNotFoundError,
    MissingThresholdError,
)
from app.services.grading_service import AttemptNotSubmittedError
from app.services.published_exam_service import (
    PracticeExamQuestionCountMismatchError,
    PracticeExamUnavailableError,
    PublishedExamService,
)

router = APIRouter()


def get_exam_service(
    session: Annotated[Session, Depends(get_session)],
) -> ExamService:
    """Use the same request-scoped database session for the whole request."""
    # Every HTTP start must honor administrator-controlled publication.
    return PublishedExamService(session)


def get_exam_attempt_service(
    session: Annotated[Session, Depends(get_session)],
) -> ExamAttemptService:
    """Attempt lifecycle operations share the request's DB session."""
    return ExamAttemptService(session)


def _learner_id(subject: str) -> UUID:
    try:
        return UUID(subject)
    except (ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication subject",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


def _resolved_version_id(
    question_key: UUID,
    attempt_id: UUID,
    attempt_service: ExamAttemptService,
) -> UUID:
    """Contract bridge: the path key is the attempt_question_id, the legacy
    key is the pinned question_version_id — resolve either, once, at the
    boundary. Everything downstream keeps the version-based logic."""
    try:
        pinned = attempt_service.resolve_question(attempt_id, question_key)
    except AttemptQuestionNotFoundError as exc:
        # Identical result for absent and foreign attempts.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam attempt not found",
        ) from exc
    return pinned.question_version_id


def _owned_attempt(
    attempt_id: UUID,
    learner_id: UUID,
    service: ExamService,
):
    try:
        return service.get_owned_attempt(
            attempt_id=attempt_id,
            learner_id=learner_id,
        )
    except ExamAttemptNotFoundError as exc:
        # Identical result for absent and foreign attempts.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam attempt not found",
        ) from exc


@router.post(
    "",
    response_model=ExamCreatedOut,
    response_model_exclude_none=True,
    status_code=status.HTTP_201_CREATED,
)
def create_exam(
    payload: ExamCreateRequest,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
) -> ExamCreatedOut:
    """Generate, persist and deliver a new exam for the JWT-authenticated user."""
    learner_id = _learner_id(subject)

    try:
        created = service.create_exam(
            learner_id=learner_id,
            certification_id=payload.certification_id,
            question_count=payload.question_count,
            category_id=payload.category_id,
            **(
                {"practice_exam_id": payload.practice_exam_id}
                if payload.practice_exam_id is not None
                else {}
            ),
        )
    except PracticeExamUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "PRACTICE_EXAM_UNAVAILABLE",
                "message": str(exc),
            },
        ) from exc
    except PracticeExamQuestionCountMismatchError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "PRACTICE_EXAM_COUNT_MISMATCH",
                "message": str(exc),
                "expected": exc.expected,
                "received": exc.received,
            },
        ) from exc
    except LearnerNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated learner not found",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except CertificationNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "CERTIFICATION_NOT_FOUND",
                "message": "Certification not found",
            },
        ) from exc
    except InvalidCategoryError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "CATEGORY_NOT_FOUND",
                "message": "Category is not part of this certification",
            },
        ) from exc
    except CategoryUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "CATEGORY_UNAVAILABLE",
                "message": "Category is not available",
            },
        ) from exc
    except AttemptInProgressError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ATTEMPT_IN_PROGRESS",
                "attempt_id": str(exc.existing_attempt_id),
            },
        ) from exc
    except MissingThresholdError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "MISSING_THRESHOLD",
                "message": "Certification has no passing threshold configured",
            },
        ) from exc
    except InsufficientQuestionsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "INSUFFICIENT_QUESTIONS",
                "requested": exc.requested,
                "available": exc.available,
            },
        ) from exc
    except InvalidQuestionCountError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    # Creation has already committed; read the recorded assignment order.
    # The service deliberately loads only public question and option columns.
    questions = service.get_exam_questions(created.attempt_id)
    return ExamCreatedOut(
        attempt_id=created.attempt_id,
        certification_id=created.certification_id,
        status="in_progress",
        question_count=created.question_count,
        questions=questions,
    )


@router.get(
    "/{attempt_id}",
    response_model=ExamResumedOut,
    response_model_exclude_none=True,
)
def get_exam_attempt(
    attempt_id: UUID,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
    attempt_service: Annotated[ExamAttemptService, Depends(get_exam_attempt_service)],
) -> ExamResumedOut:
    """Restore a previously created attempt with its saved answers.

    Never load assigned content before verifying attempt ownership. Saved
    responses are echoed (screen 06); identities of absent and foreign
    attempts are identical.
    """
    learner_id = _learner_id(subject)
    attempt = _owned_attempt(attempt_id, learner_id, service)

    # Services return frozen dataclasses — convert to the mutable pydantic
    # response models once, then attach saved-response blocks. (Mutating the
    # DTOs themselves would raise FrozenInstanceError on any attempt that
    # already has saved answers, i.e. every submitted attempt.)
    blocks = attempt_service.response_blocks(attempt)
    questions = [
        ExamQuestionOut.model_validate(question, from_attributes=True)
        for question in service.get_exam_questions(attempt.id)
    ]
    for question in questions:
        block = blocks.pop(question.id, None)
        if block is not None:
            question.response = ResponseBlockOut(**block)

    return ExamResumedOut(
        attempt_id=attempt.id,
        certification_id=attempt.certification_id,
        status=attempt.status,
        question_count=attempt.question_count,
        current_position=attempt.current_position,
        recovery_revision=getattr(attempt, "recovery_revision", None),
        questions=questions,
    )


@router.put(
    "/{attempt_id}/questions/{question_id}/flag",
    response_model=QuestionFlagSavedOut,
)
def set_question_flag(
    attempt_id: UUID,
    question_id: UUID,
    payload: QuestionFlagUpdateRequest,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
    attempt_service: Annotated[ExamAttemptService, Depends(get_exam_attempt_service)],
) -> QuestionFlagSavedOut:
    """Flag or unflag an assigned question, including a locked answer."""
    learner_id = _learner_id(subject)
    attempt = _owned_attempt(attempt_id, learner_id, service)

    try:
        pinned = attempt_service.set_question_flag(
            attempt,
            question_id,
            flagged_for_review=payload.flagged_for_review,
        )
    except AttemptQuestionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam attempt not found",
        ) from exc
    except AttemptAlreadySubmittedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attempt already submitted",
        ) from exc

    return QuestionFlagSavedOut(
        attempt_id=attempt_id,
        question_version_id=pinned.question_version_id,
        flagged_for_review=pinned.flagged_for_review,
    )


@router.patch("/{attempt_id}/progress", response_model=ProgressSavedOut)
def update_progress(
    attempt_id: UUID,
    payload: ProgressUpdateRequest,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
    attempt_service: Annotated[ExamAttemptService, Depends(get_exam_attempt_service)],
) -> ProgressSavedOut:
    """Persist the learner's current navigation position."""
    learner_id = _learner_id(subject)
    attempt = _owned_attempt(attempt_id, learner_id, service)

    try:
        attempt_service.apply_progress(
            attempt,
            payload.current_position,
            **(
                {"expected_revision": payload.expected_revision}
                if payload.expected_revision is not None
                else {}
            ),
        )
    except AttemptQuestionNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Exam attempt not found") from exc
    except RecoveryRevisionConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "RECOVERY_REVISION_CONFLICT",
                "message": "Exam progress changed elsewhere. Reload before saving again.",
            },
        ) from exc
    except AttemptAlreadySubmittedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attempt already submitted",
        ) from exc
    except InvalidResponseContentError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    answered, unanswered = attempt_service.answer_counts(attempt)
    return ProgressSavedOut(
        recovery_revision=getattr(attempt_service, "last_saved_revision", None),
        attempt_id=attempt.id,
        status="in_progress",
        current_position=payload.current_position,
        question_count=attempt.question_count,
        answered_count=answered,
        unanswered_count=unanswered,
    )


@router.put(
    "/{attempt_id}/responses/{question_id}",
    response_model=ResponseSavedOut,
    response_model_exclude_none=True,
)
def save_response(
    attempt_id: UUID,
    question_id: UUID,
    payload: ResponseSaveRequest,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
    attempt_service: Annotated[ExamAttemptService, Depends(get_exam_attempt_service)],
) -> ResponseSavedOut:
    """Save, update or clear one question's answer (draft state only).

    `question_id` carries either addressing key (contract's
    `attempt_question_id` or the pinned `question_version_id`)."""
    learner_id = _learner_id(subject)
    attempt = _owned_attempt(attempt_id, learner_id, service)
    question_version_id = _resolved_version_id(question_id, attempt_id, attempt_service)

    try:
        row = attempt_service.save_response(
            attempt,
            question_version_id,
            selected_option_ids=payload.selected_option_ids,
            text_response=payload.text_response,
            **(
                {"expected_revision": payload.expected_revision}
                if payload.expected_revision is not None
                else {}
            ),
        )
    except AttemptQuestionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam attempt not found",
        ) from exc
    except RecoveryRevisionConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "RECOVERY_REVISION_CONFLICT",
                "message": "Exam progress changed elsewhere. Reload before saving again.",
            },
        ) from exc
    except AttemptAlreadySubmittedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attempt already submitted",
        ) from exc
    except QuestionAlreadyLockedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Question already submitted",
        ) from exc
    except (NoAnswerContentError, InvalidResponseContentError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    answered, unanswered = attempt_service.answer_counts(attempt)
    if row is None:
        return ResponseSavedOut(
            recovery_revision=getattr(attempt_service, "last_saved_revision", None),
            attempt_id=attempt.id,
            question_version_id=question_version_id,
            selected_option_ids=None,
            text_response=None,
            is_submitted=False,
            answered_at=datetime.now(UTC),
            is_correct=None,
            question_count=attempt.question_count,
            answered_count=answered,
            unanswered_count=unanswered,
        )
    return ResponseSavedOut(
        recovery_revision=getattr(attempt_service, "last_saved_revision", None),
        attempt_id=attempt.id,
        question_version_id=row.question_version_id,
        selected_option_ids=[UUID(item) for item in row.selected_option_ids]
        if row.selected_option_ids
        else None,
        text_response=row.text_response,
        is_submitted=row.is_submitted,
        answered_at=row.answered_at,
        is_correct=row.is_correct,
        question_count=attempt.question_count,
        answered_count=answered,
        unanswered_count=unanswered,
    )


@router.post(
    "/{attempt_id}/responses/{question_id}/submit",
    response_model=QuestionFeedbackOut,
    response_model_exclude_none=True,
    status_code=status.HTTP_200_OK,
)
def submit_question(
    attempt_id: UUID,
    question_id: UUID,
    payload: ResponseSaveRequest,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
    attempt_service: Annotated[ExamAttemptService, Depends(get_exam_attempt_service)],
) -> QuestionFeedbackOut:
    """Lock one question's answer; feedback depends on the attempt's mode.

    Immediate mode grades the question now and returns its verdict, the
    correct option ids and explanation; deferred mode confirms the lock
    and releases nothing until after final submission.
    """
    learner_id = _learner_id(subject)
    attempt = _owned_attempt(attempt_id, learner_id, service)
    question_version_id = _resolved_version_id(question_id, attempt_id, attempt_service)

    try:
        feedback = attempt_service.submit_question(
            attempt,
            question_version_id,
            selected_option_ids=payload.selected_option_ids,
            text_response=payload.text_response,
            **(
                {"expected_revision": payload.expected_revision}
                if payload.expected_revision is not None
                else {}
            ),
        )
    except AttemptQuestionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Exam attempt not found",
        ) from exc
    except RecoveryRevisionConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "RECOVERY_REVISION_CONFLICT",
                "message": "Exam progress changed elsewhere. Reload before saving again.",
            },
        ) from exc
    except AttemptAlreadySubmittedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attempt already submitted",
        ) from exc
    except QuestionAlreadyLockedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Question already submitted",
        ) from exc
    except (NoAnswerContentError, InvalidResponseContentError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    return QuestionFeedbackOut(
        recovery_revision=getattr(attempt_service, "last_saved_revision", None),
        attempt_id=attempt.id,
        question_version_id=question_version_id,
        is_submitted=True,
        **feedback,
    )


@router.post("/{attempt_id}/submit", response_model=FinalSubmitOut)
def submit_exam(
    attempt_id: UUID,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
    attempt_service: Annotated[ExamAttemptService, Depends(get_exam_attempt_service)],
    payload: FinalSubmitRequest | None = None,
) -> FinalSubmitOut:
    """Finalize the attempt and trigger grading exactly once.

    Duplicate submissions return 409 and never create duplicate grades or
    results; repeated result reads return the stored snapshot.
    """
    learner_id = _learner_id(subject)
    attempt = _owned_attempt(attempt_id, learner_id, service)

    try:
        attempt_service.final_submit(
            attempt,
            **(
                {"expected_revision": payload.expected_revision}
                if payload is not None and payload.expected_revision is not None
                else {}
            ),
        )
    except AttemptQuestionNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Exam attempt not found") from exc
    except RecoveryRevisionConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "RECOVERY_REVISION_CONFLICT",
                "message": "Exam progress changed elsewhere. Reload before saving again.",
            },
        ) from exc
    except AttemptAlreadySubmittedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attempt already submitted",
        ) from exc
    except AttemptNotGradableError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attempt has no recorded passing threshold",
        ) from exc

    answered, unanswered = attempt_service.answer_counts(attempt)
    return FinalSubmitOut(
        recovery_revision=getattr(attempt_service, "last_saved_revision", None),
        attempt_id=attempt.id,
        status="submitted",
        question_count=attempt.question_count,
        answered_count=answered,
        unanswered_count=unanswered,
        submitted_at=attempt.submitted_at,
        results_url=f"/api/v1/exams/{attempt.id}/results",
    )


@router.get("/{attempt_id}/results", response_model=ResultsOut)
def get_results(
    attempt_id: UUID,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
    attempt_service: Annotated[ExamAttemptService, Depends(get_exam_attempt_service)],
) -> ResultsOut:
    """Score for a submitted attempt; grades lazily on the first read.

    The persisted result and per-question rows are the single source of
    truth, so revisits return the identical snapshot. No answer keys or
    explanations are included — correctness aggregates only.
    """
    learner_id = _learner_id(subject)
    attempt = _owned_attempt(attempt_id, learner_id, service)

    try:
        payload = attempt_service.results_payload(attempt)
    except AttemptNotSubmittedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attempt has not been submitted",
        ) from exc

    return ResultsOut(**payload)


@router.get("/{attempt_id}/review", response_model=CompletedExamReviewOut)
def get_completed_review(
    attempt_id: UUID,
    response: Response,
    subject: Annotated[str, Depends(get_authenticated_subject)],
    service: Annotated[ExamService, Depends(get_exam_service)],
    session: Annotated[Session, Depends(get_session)],
) -> CompletedExamReviewOut:
    """List original question previews only after final submission."""
    attempt = _owned_attempt(attempt_id, _learner_id(subject), service)
    try:
        payload = completed_review_payload(session, attempt)
    except AttemptNotSubmittedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attempt has not been submitted",
        ) from exc

    response.headers["Cache-Control"] = "no-store"
    return payload
