"""Owner-only journal persistence, with no grading or attempt mutation."""

from uuid import UUID, uuid4

from sqlalchemy import and_, delete, func
from sqlalchemy.dialects.postgresql import insert
from sqlmodel import Session, select

from app.models import (
    Certification,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    PracticeExam,
    QuestionVersion,
)
from app.models.saved_question import SavedQuestion
from app.schemas.exam_question_review import CompletedQuestionReviewOut
from app.schemas.journal import (
    SavedQuestionOut,
    SavedQuestionPageOut,
    SavedQuestionStateOut,
)
from app.services.exam_question_review_service import ExamQuestionReviewService
from app.services.exam_review_service import _preview, _review_status
from app.services.exam_service import ExamAttemptNotFoundError
from app.services.grading_service import AttemptNotSubmittedError


class SavedQuestionNotFoundError(LookupError):
    """Unknown and foreign entries deliberately have the same public response."""


def _source_names(attempt, exam, certification) -> tuple[str, str]:
    # Prefer JHEP-199 snapshots. NULL legacy names use the best available
    # catalog name; never infer an unknown exam identity from its category.
    certification_name = (
        getattr(attempt, "certification_name_snapshot", None) or certification.name
    )
    exam_name = getattr(attempt, "exam_name_snapshot", None) or (
        exam.name if exam is not None else "Practice exam"
    )
    return exam_name, certification_name


class JournalService:
    def __init__(self, session: Session) -> None:
        self._session = session

    def _owned_pin(
        self, *, attempt_id: UUID, question_version_id: UUID, learner_id: UUID
    ) -> ExamAttemptQuestion:
        # Establish ownership and membership before exposing completion state.
        row = self._session.exec(
            select(ExamAttemptQuestion, ExamAttempt)
            .join(ExamAttempt, ExamAttempt.id == ExamAttemptQuestion.attempt_id)
            .where(
                ExamAttempt.id == attempt_id,
                ExamAttempt.user_id == learner_id,
                ExamAttemptQuestion.question_version_id == question_version_id,
            )
        ).first()
        if row is None:
            raise ExamAttemptNotFoundError("Exam attempt not found")
        pin, attempt = row
        if attempt.status != "submitted":
            raise AttemptNotSubmittedError("Attempt must be submitted first")
        return pin

    @staticmethod
    def _owned_entries(learner_id: UUID):
        return (
            select(SavedQuestion, ExamAttemptQuestion, ExamAttempt)
            .select_from(SavedQuestion)
            .join(
                ExamAttemptQuestion,
                ExamAttemptQuestion.id == SavedQuestion.attempt_question_id,
            )
            .join(ExamAttempt, ExamAttempt.id == ExamAttemptQuestion.attempt_id)
            .where(
                ExamAttempt.user_id == learner_id,
                ExamAttempt.status == "submitted",
            )
        )

    def _state(self, pin_id: UUID) -> SavedQuestionStateOut:
        entry = self._session.exec(
            select(SavedQuestion).where(SavedQuestion.attempt_question_id == pin_id)
        ).first()
        if entry is None:
            return SavedQuestionStateOut(saved=False)
        return SavedQuestionStateOut(
            saved=True, entry_id=entry.id, saved_at=entry.saved_at
        )

    def state(
        self, *, attempt_id: UUID, question_version_id: UUID, learner_id: UUID
    ) -> SavedQuestionStateOut:
        with self._session.no_autoflush:
            pin = self._owned_pin(
                attempt_id=attempt_id,
                question_version_id=question_version_id,
                learner_id=learner_id,
            )
            return self._state(pin.id)

    def save(
        self, *, attempt_id: UUID, question_version_id: UUID, learner_id: UUID
    ) -> SavedQuestionStateOut:
        pin = self._owned_pin(
            attempt_id=attempt_id,
            question_version_id=question_version_id,
            learner_id=learner_id,
        )
        pin_id = pin.id
        # Atomic PostgreSQL upsert, not a SELECT-then-INSERT race. A duplicate
        # retains the original ID/date, including simultaneous requests.
        statement = (
            insert(SavedQuestion)
            .values(id=uuid4(), attempt_question_id=pin_id, saved_at=func.now())
            .on_conflict_do_nothing(index_elements=["attempt_question_id"])
        )
        self._session.execute(statement)
        self._session.commit()
        return self._state(pin_id)

    def remove(
        self, *, attempt_id: UUID, question_version_id: UUID, learner_id: UUID
    ) -> None:
        pin = self._owned_pin(
            attempt_id=attempt_id,
            question_version_id=question_version_id,
            learner_id=learner_id,
        )
        self._session.execute(
            delete(SavedQuestion).where(SavedQuestion.attempt_question_id == pin.id)
        )
        self._session.commit()

    def remove_entry(self, *, entry_id: UUID, learner_id: UUID) -> None:
        row = self._session.exec(
            self._owned_entries(learner_id).where(SavedQuestion.id == entry_id)
        ).first()
        if row is None:
            raise SavedQuestionNotFoundError("Saved question not found")
        self._session.execute(delete(SavedQuestion).where(SavedQuestion.id == entry_id))
        self._session.commit()

    def read(self, *, entry_id: UUID, learner_id: UUID) -> CompletedQuestionReviewOut:
        with self._session.no_autoflush:
            row = self._session.exec(
                self._owned_entries(learner_id).where(SavedQuestion.id == entry_id)
            ).first()
            if row is None:
                raise SavedQuestionNotFoundError("Saved question not found")
            _, pin, attempt = row
            # No second review implementation, current-version lookup, regrade
            # or feedback override. The existing service remains authoritative.
            return ExamQuestionReviewService(self._session).read(
                attempt_id=attempt.id,
                question_version_id=pin.question_version_id,
                learner_id=learner_id,
            )

    def list_entries(
        self, *, learner_id: UUID, limit: int = 20, offset: int = 0
    ) -> SavedQuestionPageOut:
        if not 1 <= limit <= 100 or offset < 0:
            raise ValueError("Invalid journal pagination")
        with self._session.no_autoflush:
            owned = self._owned_entries(learner_id)
            total = self._session.exec(
                select(func.count()).select_from(owned.subquery())
            ).one()
            statement = (
                owned.add_columns(
                    QuestionVersion,
                    Certification,
                    PracticeExam,
                    ExamQuestionGrade,
                    ExamResponse,
                )
                .join(
                    QuestionVersion,
                    QuestionVersion.id == ExamAttemptQuestion.question_version_id,
                )
                .join(Certification, Certification.id == ExamAttempt.certification_id)
                .outerjoin(
                    PracticeExam, PracticeExam.id == ExamAttempt.practice_exam_id
                )
                .outerjoin(
                    ExamQuestionGrade,
                    and_(
                        ExamQuestionGrade.attempt_id == ExamAttempt.id,
                        ExamQuestionGrade.question_version_id
                        == ExamAttemptQuestion.question_version_id,
                    ),
                )
                .outerjoin(
                    ExamResponse,
                    and_(
                        ExamResponse.attempt_id == ExamAttempt.id,
                        ExamResponse.question_version_id
                        == ExamAttemptQuestion.question_version_id,
                        ExamResponse.is_submitted.is_(True),
                    ),
                )
                .order_by(SavedQuestion.saved_at.desc(), SavedQuestion.id.desc())
                .limit(limit)
                .offset(offset)
            )
            items = []
            for (
                entry,
                pin,
                attempt,
                version,
                cert,
                exam,
                grade,
                response,
            ) in self._session.exec(statement).all():
                exam_name, certification_name = _source_names(attempt, exam, cert)
                items.append(
                    SavedQuestionOut(
                        id=entry.id,
                        attempt_id=attempt.id,
                        question_version_id=pin.question_version_id,
                        position=pin.position,
                        question_count=attempt.question_count,
                        preview=_preview(version.question_text, pin.position),
                        question_type=version.question_type,
                        source_exam_name=exam_name,
                        certification_name=certification_name,
                        submitted_at=attempt.submitted_at,
                        saved_at=entry.saved_at,
                        status=_review_status(version.question_type, grade, response),
                    )
                )
            return SavedQuestionPageOut(
                items=items, total=total, limit=limit, offset=offset
            )
