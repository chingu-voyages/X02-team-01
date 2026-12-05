"""Admin-only exam configuration and atomic publication rules (JHEP-107/126).

Publication state belongs to a configured PracticeExam, not to the parent
Certification, Category, or individual Question. Existing attempts are untouched.
"""

import hashlib
import json
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.core.config import settings
from app.core.exam_question_mix import (
    QUESTION_TYPES,
    configured_question_mix,
    mix_shortages,
)
from app.models import Category, Certification, ExamAttempt, PracticeExam
from app.repositories.exam_question_mix_repository import (
    eligible_counts_for_practice_exams,
    eligible_type_counts,
)
from app.repositories.question_eligibility import eligible_exam_questions_statement
from app.schemas.admin_practice_exam import (
    PracticeExamConfigurationUpdate,
    PracticeExamCreate,
)


class PracticeExamNotFoundError(LookupError):
    """Unknown practice-exam ID."""


class PracticeExamScopeError(ValueError):
    """The selected certification/category combination does not exist."""


class PracticeExamNameConflictError(ValueError):
    """An exam with this name already exists in the category."""


class PracticeExamNotEditableError(ValueError):
    """The requested exam configuration change is not permitted."""


class PracticeExamConfigurationConflictError(ValueError):
    """The administrator's saved configuration is no longer current."""


class PracticeExamDeletionError(ValueError):
    """Deleting this exam would violate its lifecycle or data protection rules."""

    def __init__(self, code: str, message: str) -> None:
        self.code = code
        super().__init__(message)


class PracticeExamNotReadyError(ValueError):
    """Publishing was rejected without changing database state."""

    def __init__(self, readiness: "ExamReadiness") -> None:
        self.readiness = readiness
        super().__init__("Practice exam is not ready to publish")


@dataclass(frozen=True)
class ReadinessIssue:
    code: str
    message: str


@dataclass(frozen=True)
class ExamReadiness:
    ready: bool
    required_question_count: int | None
    eligible_question_count: int
    issues: list[ReadinessIssue]


@dataclass(frozen=True)
class PracticeExamDetails:
    id: UUID
    certification_id: UUID
    certification_name: str
    category_id: UUID
    category_name: str
    name: str
    question_count: int | None
    status: str
    readiness: ExamReadiness
    configuration_token: str
    short_answer_count: int | None = None
    essay_count: int | None = None


def _configuration_token(exam: PracticeExam) -> str:
    """Identify editable state, excluding live readiness and question availability."""
    state = [
        str(exam.id),
        str(exam.certification_id),
        str(exam.category_id),
        exam.name,
        exam.question_count,
        exam.short_answer_count,
        exam.essay_count,
        exam.status,
    ]
    encoded = json.dumps(state, ensure_ascii=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def _eligible_question_count(session: Session, exam: PracticeExam) -> int:
    """Use the *same* eligibility query as randomized exam selection."""
    eligible = eligible_exam_questions_statement().subquery()
    count = session.exec(
        select(func.count(eligible.c.question_id.distinct())).where(
            eligible.c.certification_id == exam.certification_id,
            eligible.c.category_id == exam.category_id,
        )
    ).one()
    return int(count)


def _readiness(
    session: Session,
    exam: PracticeExam,
    certification: Certification,
    category: Category,
) -> ExamReadiness:
    """Retrieve current availability for an individual exam."""
    available = _eligible_question_count(session, exam)
    available_by_type = dict.fromkeys(QUESTION_TYPES, 0)

    if (
        configured_question_mix(
            exam.question_count,
            exam.short_answer_count,
            exam.essay_count,
        )
        is not None
    ):
        available_by_type = eligible_type_counts(
            session, exam.certification_id, exam.category_id
        )

    return _readiness_from_counts(
        exam,
        certification,
        category,
        available,
        available_by_type,
    )


def _readiness_from_counts(
    exam: PracticeExam,
    certification: Certification,
    category: Category,
    available: int,
    available_by_type: dict[str, int],
) -> ExamReadiness:
    """Evaluate readiness without issuing database queries."""
    issues: list[ReadinessIssue] = []
    count = exam.question_count

    if not certification.is_published:
        issues.append(
            ReadinessIssue(
                "CERTIFICATION_UNPUBLISHED",
                "Publish the parent certification first.",
            )
        )
    if not category.is_published:
        issues.append(
            ReadinessIssue(
                "CATEGORY_UNPUBLISHED",
                "Publish the parent category first.",
            )
        )
    if (
        certification.passing_threshold_pct is None
        or not 0 <= certification.passing_threshold_pct <= 100
    ):
        issues.append(
            ReadinessIssue(
                "PASSING_THRESHOLD_MISSING",
                "Configure a passing threshold between 0 and 100%.",
            )
        )
    if count is None:
        issues.append(
            ReadinessIssue(
                "QUESTION_COUNT_MISSING",
                "Configure the exam question count before publishing (JHEP-107).",
            )
        )
    elif not 1 <= count <= min(100, settings.max_exam_questions):
        issues.append(
            ReadinessIssue(
                "QUESTION_COUNT_INVALID",
                "Set a question count within the configured 1–100 limit.",
            )
        )

    if count is not None and available < count:
        issues.append(
            ReadinessIssue(
                "INSUFFICIENT_PUBLISHED_QUESTIONS",
                (
                    f"Need {count} eligible published questions; "
                    f"only {available} available."
                ),
            )
        )

    required_mix = configured_question_mix(
        count, exam.short_answer_count, exam.essay_count
    )
    if required_mix is not None:
        for index, message in enumerate(mix_shortages(required_mix, available_by_type)):
            issues.append(
                ReadinessIssue(f"INSUFFICIENT_QUESTION_TYPE_{index}", message)
            )

    return ExamReadiness(
        ready=not issues,
        required_question_count=count,
        eligible_question_count=available,
        issues=issues,
    )


def _details(
    session: Session,
    exam: PracticeExam,
    certification: Certification,
    category: Category,
    *,
    readiness: ExamReadiness | None = None,
) -> PracticeExamDetails:
    return PracticeExamDetails(
        id=exam.id,
        certification_id=exam.certification_id,
        certification_name=certification.name,
        category_id=exam.category_id,
        category_name=category.name,
        name=exam.name,
        question_count=exam.question_count,
        status=exam.status,
        readiness=(
            readiness
            if readiness is not None
            else _readiness(session, exam, certification, category)
        ),
        configuration_token=_configuration_token(exam),
        short_answer_count=exam.short_answer_count,
        essay_count=exam.essay_count,
    )


def _scope(session: Session, exam: PracticeExam) -> tuple[Certification, Category]:
    certification = session.get(Certification, exam.certification_id)
    category = session.get(Category, exam.category_id)
    if (
        certification is None
        or category is None
        or category.certification_id != exam.certification_id
    ):
        raise PracticeExamScopeError("Exam certification/category is invalid")
    return certification, category


def list_practice_exams(session: Session) -> list[PracticeExamDetails]:
    """List managed exams with bounded database query counts."""
    rows = session.exec(
        select(PracticeExam, Certification, Category)
        .select_from(PracticeExam)
        .outerjoin(
            Certification,
            Certification.id == PracticeExam.certification_id,
        )
        .outerjoin(
            Category,
            Category.id == PracticeExam.category_id,
        )
        .order_by(PracticeExam.name, PracticeExam.id)
    ).all()

    if not rows:
        return []

    availability = eligible_counts_for_practice_exams(session)
    empty_availability = (0, dict.fromkeys(QUESTION_TYPES, 0))
    details = []

    for exam, certification, category in rows:
        if (
            certification is None
            or category is None
            or category.certification_id != exam.certification_id
        ):
            raise PracticeExamScopeError("Exam certification/category is invalid")

        available, available_by_type = availability.get(
            (exam.certification_id, exam.category_id),
            empty_availability,
        )

        readiness = _readiness_from_counts(
            exam,
            certification,
            category,
            available,
            available_by_type,
        )

        details.append(
            _details(
                session,
                exam,
                certification,
                category,
                readiness=readiness,
            )
        )

    return details


def get_practice_exam(session: Session, exam_id: UUID) -> PracticeExamDetails:
    exam = session.get(PracticeExam, exam_id)
    if exam is None:
        raise PracticeExamNotFoundError("Practice exam not found")
    certification, category = _scope(session, exam)
    return _details(session, exam, certification, category)


def create_practice_exam(
    session: Session, payload: PracticeExamCreate
) -> PracticeExamDetails:
    certification = session.get(Certification, payload.certification_id)
    category = session.get(Category, payload.category_id)
    if certification is None or category is None:
        raise PracticeExamScopeError("Certification or category not found")
    if category.certification_id != certification.id:
        raise PracticeExamScopeError("Category does not belong to certification")

    existing = session.exec(
        select(PracticeExam.id).where(
            PracticeExam.category_id == payload.category_id,
            PracticeExam.name == payload.name,
        )
    ).first()
    if existing is not None:
        raise PracticeExamNameConflictError("Exam name already exists in category")

    exam = PracticeExam(
        certification_id=payload.certification_id,
        category_id=payload.category_id,
        name=payload.name,
        question_count=payload.question_count,
        short_answer_count=payload.short_answer_count,
        essay_count=payload.essay_count,
        status="draft",
    )
    try:
        session.add(exam)
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise PracticeExamNameConflictError(
            "Exam already exists or its catalog scope is invalid"
        ) from exc
    except Exception:
        session.rollback()
        raise
    session.refresh(exam)
    return _details(session, exam, certification, category)


def update_practice_exam(
    session: Session, exam_id: UUID, payload: PracticeExamConfigurationUpdate
) -> PracticeExamDetails:
    """Edit a draft or change an unpublished exam's count for future attempts.

    Share the publication row lock so a concurrent publish cannot race an
    edit. Do not change publication state, existing attempts, or pinned questions.
    """
    try:
        exam = session.exec(
            select(PracticeExam)
            .where(PracticeExam.id == exam_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).first()
        if exam is None:
            raise PracticeExamNotFoundError("Practice exam not found")

        _require_configuration_token(exam, payload.expected_configuration_token)

        if exam.status not in ("draft", "unpublished"):
            raise PracticeExamNotEditableError(
                "Unpublish the practice exam before editing"
            )

        if exam.status == "unpublished" and (
            payload.certification_id != exam.certification_id
            or payload.category_id != exam.category_id
            or payload.name != exam.name
        ):
            raise PracticeExamNotEditableError(
                "Only the question count and mix can be changed for an unpublished practice exam"
            )

        certification = session.get(Certification, payload.certification_id)
        category = session.get(Category, payload.category_id)
        if certification is None or category is None:
            raise PracticeExamScopeError("Certification or category not found")
        if category.certification_id != certification.id:
            raise PracticeExamScopeError("Category does not belong to certification")

        existing = session.exec(
            select(PracticeExam.id).where(
                PracticeExam.category_id == payload.category_id,
                PracticeExam.name == payload.name,
                PracticeExam.id != exam_id,
            )
        ).first()
        if existing is not None:
            raise PracticeExamNameConflictError("Exam name already exists in category")

        # An older client omitting both fields must not clear a custom mix.
        mix_supplied = "short_answer_count" in payload.model_fields_set
        short_count = (
            payload.short_answer_count if mix_supplied else exam.short_answer_count
        )
        essay_count = payload.essay_count if mix_supplied else exam.essay_count
        try:
            configured_question_mix(payload.question_count, short_count, essay_count)
        except ValueError as exc:
            raise PracticeExamNotEditableError(str(exc)) from exc
        exam.short_answer_count = short_count
        exam.essay_count = essay_count
        exam.certification_id = payload.certification_id
        exam.category_id = payload.category_id
        exam.name = payload.name
        exam.question_count = payload.question_count

        session.add(exam)
        session.flush()
        snapshot = _details(session, exam, certification, category)
        session.commit()
        return snapshot
    except IntegrityError as exc:
        session.rollback()
        raise PracticeExamNameConflictError(
            "Exam already exists or its catalog scope is invalid"
        ) from exc
    except Exception:
        session.rollback()
        raise


def _require_configuration_token(exam: PracticeExam, expected: str | None) -> None:
    """Check the reviewed configuration while holding the refreshed exam row lock."""
    if expected != _configuration_token(exam):
        raise PracticeExamConfigurationConflictError(
            "This practice exam changed or its configuration was not verified. "
            "Review the latest saved configuration before trying again."
        )


def set_practice_exam_publication(
    session: Session,
    exam_id: UUID,
    *,
    is_published: bool,
    expected_configuration_token: str | None = None,
) -> PracticeExamDetails:
    """Serialize verified updates; repeated operations with a current token are no-ops.

    FOR UPDATE locks the row on PostgreSQL (our deployment database), so
    concurrent publish/unpublish requests execute in a definite order.
    It is ignored by SQLite, which is used only by isolated unit tests.
    """
    try:
        exam = session.exec(
            select(PracticeExam)
            .where(PracticeExam.id == exam_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).first()
        if exam is None:
            raise PracticeExamNotFoundError("Practice exam not found")

        _require_configuration_token(exam, expected_configuration_token)
        certification, category = _scope(session, exam)
        desired_status = "published" if is_published else "unpublished"

        if exam.status == desired_status:
            # No duplicate write; release the database row lock promptly.
            snapshot = _details(session, exam, certification, category)
            session.rollback()
            return snapshot

        if is_published:
            readiness = _readiness(session, exam, certification, category)
            if not readiness.ready:
                raise PracticeExamNotReadyError(readiness)

        exam.status = desired_status
        session.add(exam)
        session.flush()
        snapshot = _details(session, exam, certification, category)
        session.commit()
        return snapshot
    except Exception:
        # Explicit rollback also releases a SELECT FOR UPDATE lock on errors.
        session.rollback()
        raise


def delete_practice_exam(
    session: Session,
    exam_id: UUID,
    *,
    expected_configuration_token: str | None = None,
) -> None:
    """Delete only a reviewed, unpublished, unused configuration; never history.

    The exclusive row lock serializes deletion with publication changes and
    the shared lock taken by PublishedExamService when starting an attempt.
    The foreign key remains the final database-level protection.
    """
    try:
        exam = session.exec(
            select(PracticeExam)
            .where(PracticeExam.id == exam_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).first()
        if exam is None:
            raise PracticeExamNotFoundError("Practice exam not found")

        _require_configuration_token(exam, expected_configuration_token)
        if exam.status not in ("draft", "unpublished"):
            raise PracticeExamDeletionError(
                "PRACTICE_EXAM_PUBLISHED",
                "Unpublish the practice exam before deleting it.",
            )

        existing_attempt = session.exec(
            select(ExamAttempt.id)
            .where(ExamAttempt.practice_exam_id == exam_id)
            .limit(1)
        ).first()
        if existing_attempt is not None:
            raise PracticeExamDeletionError(
                "PRACTICE_EXAM_HAS_ATTEMPTS",
                "This exam has learner attempts and cannot be deleted. "
                "Keep it unpublished to preserve learner history.",
            )

        session.delete(exam)
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise PracticeExamDeletionError(
            "PRACTICE_EXAM_DELETE_CONFLICT",
            "This practice exam is linked to other records and cannot be deleted. "
            "Refresh the exam list and try again only if it has no learner history.",
        ) from exc
    except Exception:
        session.rollback()
        raise
