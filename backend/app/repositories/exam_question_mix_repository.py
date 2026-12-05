"""Per-type availability and exact selection using the existing eligibility rules."""

from collections import Counter
from random import SystemRandom
from uuid import UUID

from sqlalchemy import and_, case, func, or_
from sqlmodel import Session, select

from app.core.exam_question_mix import QUESTION_TYPES, mix_shortages
from app.models import PracticeExam, QuestionVersion
from app.repositories.question_eligibility import eligible_exam_questions_statement
from app.repositories.question_repository import ExamQuestionSelection


class QuestionMixUnavailableError(ValueError):
    """The live pool cannot produce the saved exact composition."""


def _typed_eligible():
    eligible = eligible_exam_questions_statement().subquery()
    return (
        select(
            eligible.c.question_id,
            eligible.c.question_version_id,
            eligible.c.certification_id,
            eligible.c.category_id,
            QuestionVersion.question_type,
        )
        .select_from(eligible)
        .join(QuestionVersion, QuestionVersion.id == eligible.c.question_version_id)
        .subquery()
    )


def eligible_type_counts(
    session: Session, certification_id: UUID, category_id: UUID
) -> dict[str, int]:
    pool = _typed_eligible()
    rows = session.exec(
        select(pool.c.question_type, func.count(pool.c.question_id.distinct()))
        .where(
            pool.c.certification_id == certification_id,
            pool.c.category_id == category_id,
        )
        .group_by(pool.c.question_type)
    ).all()
    counts = dict.fromkeys(QUESTION_TYPES, 0)
    for kind, count in rows:
        if kind in counts:
            counts[kind] = int(count)
    return counts


def eligible_counts_for_practice_exams(
    session: Session,
) -> dict[tuple[UUID, UUID], tuple[int, dict[str, int]]]:
    """Batch total and per-type availability for configured exam scopes."""
    pool = _typed_eligible()

    configured_scope = (
        select(PracticeExam.id)
        .where(
            PracticeExam.certification_id == pool.c.certification_id,
            PracticeExam.category_id == pool.c.category_id,
        )
        .exists()
    )

    type_counts = [
        func.count(case((pool.c.question_type == kind, pool.c.question_id)).distinct())
        for kind in QUESTION_TYPES
    ]

    rows = session.exec(
        select(
            pool.c.certification_id,
            pool.c.category_id,
            func.count(pool.c.question_id.distinct()),
            *type_counts,
        )
        .where(configured_scope)
        .group_by(
            pool.c.certification_id,
            pool.c.category_id,
        )
    ).all()

    availability = {}
    for certification_id, category_id, total, *counts in rows:
        availability[(certification_id, category_id)] = (
            int(total),
            {
                kind: int(count)
                for kind, count in zip(QUESTION_TYPES, counts, strict=True)
            },
        )

    return availability


def select_question_mix(
    session: Session,
    certification_id: UUID,
    category_id: UUID | None,
    required: dict[str, int],
    total: int,
) -> list[ExamQuestionSelection]:
    """Use one SQL statement/snapshot; never fill a short bucket with another type.

    Random ranking samples independently within each type. A final shuffle
    interleaves the sampled questions rather than presenting grouped types.
    The caller validates uniqueness and persists the attempt atomically.
    """
    if (
        set(required) != set(QUESTION_TYPES)
        or any(
            isinstance(value, bool) or not isinstance(value, int) or value < 0
            for value in required.values()
        )
        or sum(required.values()) != total
        or total < 1
        or category_id is None
    ):
        raise ValueError("Invalid saved question mix.")
    pool = _typed_eligible()
    ranked = (
        select(
            pool.c.question_id,
            pool.c.question_version_id,
            pool.c.question_type,
            func.row_number()
            .over(partition_by=pool.c.question_type, order_by=func.random())
            .label("type_rank"),
        )
        .where(
            pool.c.certification_id == certification_id,
            pool.c.category_id == category_id,
        )
        .subquery()
    )
    rows = session.exec(
        select(
            ranked.c.question_id, ranked.c.question_version_id, ranked.c.question_type
        ).where(
            or_(
                *[
                    and_(ranked.c.question_type == kind, ranked.c.type_rank <= count)
                    for kind, count in required.items()
                    if count > 0
                ]
            )
        )
    ).all()
    actual = Counter(row.question_type for row in rows)
    shortages = mix_shortages(required, dict(actual))
    if shortages:
        raise QuestionMixUnavailableError(
            "This exam's configured question mix is no longer available. "
            + " ".join(shortages)
            + " Ask an administrator to update the exam or question bank."
        )
    selected = [
        ExamQuestionSelection(
            question_id=row.question_id, question_version_id=row.question_version_id
        )
        for row in rows
    ]
    SystemRandom().shuffle(selected)
    return selected
