"""Durable, conservative AI request reservations; not a grading table."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, Index
from sqlmodel import Field, SQLModel


class ShortAnswerAiDispatch(SQLModel, table=True):
    __tablename__ = "short_answer_ai_dispatches"

    __table_args__ = (
        CheckConstraint(
            "reserved_microusd IN (0, 1175)", name="ck_short_ai_dispatch_cost"
        ),
        Index("ix_short_ai_dispatch_time", "dispatched_at"),
        Index("ix_short_ai_dispatch_learner_time", "learner_id", "dispatched_at"),
    )

    # Intentionally independent of cascading response deletes: deleting a
    # response must not release previously reserved provider spend.
    attempt_id: UUID = Field(primary_key=True)
    question_version_id: UUID = Field(primary_key=True)
    learner_id: UUID = Field(nullable=False)
    dispatched_at: datetime = Field(sa_type=DateTime(timezone=True), nullable=False)
    # Zero is a terminal skip. Positive is a reservation, even on failure.
    reserved_microusd: int = Field(nullable=False)
