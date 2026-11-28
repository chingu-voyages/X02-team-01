"""A bookmark of an immutable attempt/question pin, not a copied answer."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKeyConstraint, Index, UniqueConstraint, func
from sqlmodel import Field, SQLModel


class SavedQuestion(SQLModel, table=True):
    __tablename__ = "saved_questions"
    __table_args__ = (
        UniqueConstraint(
            "attempt_question_id", name="uq_saved_questions_attempt_question"
        ),
        ForeignKeyConstraint(
            ["attempt_question_id"],
            ["exam_attempt_questions.id"],
            name="fk_saved_questions_attempt_question",
            ondelete="CASCADE",
        ),
        Index("ix_saved_questions_saved_at_id", "saved_at", "id"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    # Ownership is inherited through the pin's attempt. There is no writable
    # user_id or independent question/version pair that could disagree with it.
    attempt_question_id: UUID = Field(nullable=False)
    saved_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_type=DateTime(timezone=True),
        nullable=False,
        sa_column_kwargs={"server_default": func.now()},
    )
