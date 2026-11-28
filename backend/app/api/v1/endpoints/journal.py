"""Authenticated journal routes; identity always comes from the access token."""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlmodel import Session

from app.api.deps import get_authenticated_subject
from app.api.v1.endpoints.exams import _learner_id
from app.db.session import get_session
from app.schemas.exam_question_review import CompletedQuestionReviewOut
from app.schemas.journal import SavedQuestionPageOut, SavedQuestionStateOut
from app.services.exam_question_review_service import HistoricalReviewUnavailableError
from app.services.exam_service import ExamAttemptNotFoundError
from app.services.grading_service import AttemptNotSubmittedError
from app.services.journal_service import JournalService, SavedQuestionNotFoundError

PRIVATE_HEADERS = {"Cache-Control": "no-store"}


def _private_response(response: Response) -> None:
    response.headers.update(PRIVATE_HEADERS)


router = APIRouter(dependencies=[Depends(_private_response)])


def get_journal_service(
    session: Annotated[Session, Depends(get_session)],
) -> JournalService:
    return JournalService(session)


Subject = Annotated[str, Depends(get_authenticated_subject)]
Service = Annotated[JournalService, Depends(get_journal_service)]


@contextmanager
def _journal_errors() -> Iterator[None]:
    try:
        yield
    except SavedQuestionNotFoundError as exc:
        raise HTTPException(
            status_code=404, detail="Saved question not found", headers=PRIVATE_HEADERS
        ) from exc
    except ExamAttemptNotFoundError as exc:
        raise HTTPException(
            status_code=404, detail="Exam attempt not found", headers=PRIVATE_HEADERS
        ) from exc
    except AttemptNotSubmittedError as exc:
        raise HTTPException(
            status_code=409,
            detail="Complete this exam before saving or reviewing its questions.",
            headers=PRIVATE_HEADERS,
        ) from exc
    except HistoricalReviewUnavailableError as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "QUESTION_REVIEW_UNAVAILABLE",
                "message": "The recorded question review is unavailable.",
            },
            headers=PRIVATE_HEADERS,
        ) from exc


@router.get("", response_model=SavedQuestionPageOut)
def list_saved_questions(
    subject: Subject,
    service: Service,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> SavedQuestionPageOut:
    learner_id = _learner_id(subject)
    with _journal_errors():
        return service.list_entries(learner_id=learner_id, limit=limit, offset=offset)


@router.get(
    "/attempts/{attempt_id}/questions/{question_version_id}",
    response_model=SavedQuestionStateOut,
)
def read_saved_question_state(
    attempt_id: UUID, question_version_id: UUID, subject: Subject, service: Service
) -> SavedQuestionStateOut:
    learner_id = _learner_id(subject)
    with _journal_errors():
        return service.state(
            attempt_id=attempt_id,
            question_version_id=question_version_id,
            learner_id=learner_id,
        )


@router.put(
    "/attempts/{attempt_id}/questions/{question_version_id}",
    response_model=SavedQuestionStateOut,
)
def save_question(
    attempt_id: UUID, question_version_id: UUID, subject: Subject, service: Service
) -> SavedQuestionStateOut:
    learner_id = _learner_id(subject)
    with _journal_errors():
        return service.save(
            attempt_id=attempt_id,
            question_version_id=question_version_id,
            learner_id=learner_id,
        )


@router.delete(
    "/attempts/{attempt_id}/questions/{question_version_id}", status_code=204
)
def remove_saved_question(
    attempt_id: UUID, question_version_id: UUID, subject: Subject, service: Service
) -> Response:
    learner_id = _learner_id(subject)
    with _journal_errors():
        service.remove(
            attempt_id=attempt_id,
            question_version_id=question_version_id,
            learner_id=learner_id,
        )
    return Response(status_code=204, headers=PRIVATE_HEADERS)


@router.get("/{entry_id}/review", response_model=CompletedQuestionReviewOut)
def read_saved_question_review(
    entry_id: UUID, subject: Subject, service: Service
) -> CompletedQuestionReviewOut:
    learner_id = _learner_id(subject)
    with _journal_errors():
        return service.read(entry_id=entry_id, learner_id=learner_id)


@router.delete("/{entry_id}", status_code=204)
def remove_journal_entry(
    entry_id: UUID, subject: Subject, service: Service
) -> Response:
    learner_id = _learner_id(subject)
    with _journal_errors():
        service.remove_entry(entry_id=entry_id, learner_id=learner_id)
    return Response(status_code=204, headers=PRIVATE_HEADERS)
