"""Learner-visible exams whose live eligible pool satisfies their saved mix."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import and_, case, func, or_
from sqlmodel import Session, select

from app.core.config import settings
from app.models import Category, Certification, PracticeExam, QuestionVersion
from app.repositories.question_eligibility import eligible_exam_questions_statement


@dataclass(frozen=True)
class AvailablePracticeExam:
    id: UUID
    certification_id: UUID
    certification_name: str
    category_id: UUID
    category_name: str
    name: str
    question_count: int
    available_question_count: int


class SQLModelPracticeExamCatalogRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def list_available(self) -> list[AvailablePracticeExam]:
        eligible = eligible_exam_questions_statement().subquery()

        def type_count(kind: str):
            return func.count(
                case(
                    (QuestionVersion.question_type == kind, eligible.c.question_id),
                    else_=None,
                ).distinct()
            ).label(kind)

        counts = (
            select(
                eligible.c.certification_id.label("certification_id"),
                eligible.c.category_id.label("category_id"),
                func.count(eligible.c.question_id.distinct()).label("available"),
                type_count("multiple_choice"),
                type_count("short_answer"),
                type_count("essay"),
            )
            .select_from(eligible)
            .join(QuestionVersion, QuestionVersion.id == eligible.c.question_version_id)
            .where(eligible.c.category_id.is_not(None))
            .group_by(eligible.c.certification_id, eligible.c.category_id)
            .subquery()
        )
        legacy_mix = and_(
            PracticeExam.short_answer_count.is_(None),
            PracticeExam.essay_count.is_(None),
        )
        exact_mix_available = and_(
            counts.c.short_answer >= PracticeExam.short_answer_count,
            counts.c.essay >= PracticeExam.essay_count,
            counts.c.multiple_choice
            >= PracticeExam.question_count
            - PracticeExam.short_answer_count
            - PracticeExam.essay_count,
        )
        rows = self._session.exec(
            select(
                PracticeExam.id,
                PracticeExam.certification_id,
                Certification.name.label("certification_name"),
                PracticeExam.category_id,
                Category.name.label("category_name"),
                PracticeExam.name,
                PracticeExam.question_count,
                counts.c.available,
            )
            .select_from(PracticeExam)
            .join(Certification, Certification.id == PracticeExam.certification_id)
            .join(
                Category,
                and_(
                    Category.id == PracticeExam.category_id,
                    Category.certification_id == PracticeExam.certification_id,
                ),
            )
            .join(
                counts,
                and_(
                    counts.c.certification_id == PracticeExam.certification_id,
                    counts.c.category_id == PracticeExam.category_id,
                ),
            )
            .where(
                PracticeExam.status == "published",
                PracticeExam.question_count.is_not(None),
                PracticeExam.question_count >= 1,
                PracticeExam.question_count <= settings.max_exam_questions,
                Certification.is_published.is_(True),
                Category.is_published.is_(True),
                Certification.passing_threshold_pct.is_not(None),
                counts.c.available >= PracticeExam.question_count,
                or_(legacy_mix, exact_mix_available),
            )
            .order_by(
                func.lower(Certification.name),
                func.lower(Category.name),
                func.lower(PracticeExam.name),
                PracticeExam.id,
            )
        ).all()
        return [
            AvailablePracticeExam(
                id=row.id,
                certification_id=row.certification_id,
                certification_name=row.certification_name,
                category_id=row.category_id,
                category_name=row.category_name,
                name=row.name,
                question_count=row.question_count,
                available_question_count=row.available,
            )
            for row in rows
        ]
