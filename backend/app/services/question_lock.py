"""Shared transaction lock for mutations of a logical question."""

from uuid import UUID

from sqlmodel import Session, select

from app.models.question import Question


def lock_question(session: Session, question_id: UUID) -> Question | None:
    """Lock the parent before reading versions or mutating child records.

    Callers own authorization and transaction completion. Always refresh the
    parent after waiting for another writer, including in reused ORM sessions.
    """
    return session.exec(
        select(Question)
        .where(Question.id == question_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).first()
