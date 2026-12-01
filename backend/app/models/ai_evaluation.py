"""Private provisional AI evidence; never part of authoritative grading."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Index,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class ShortAnswerAiEvaluation(SQLModel, table=True):
    __tablename__ = "short_answer_ai_evaluations"

    __table_args__ = (
        ForeignKeyConstraint(
            ["attempt_id", "question_version_id"],
            ["exam_responses.attempt_id", "exam_responses.question_version_id"],
            name="fk_short_ai_response",
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "status IN ('pending', 'processing', 'ready', 'unavailable')",
            name="ck_short_ai_status",
        ),
        CheckConstraint(
            "max_points > 0 AND (provisional_score IS NULL OR "
            "provisional_score BETWEEN 0 AND max_points)",
            name="ck_short_ai_score",
        ),
        CheckConstraint(
            "jsonb_typeof(rubric_snapshot) = 'array' AND "
            "jsonb_array_length(rubric_snapshot) BETWEEN 1 AND 12",
            name="ck_short_ai_rubric",
        ),
        CheckConstraint(
            "length(input_digest) = 64 AND provider = 'openai'",
            name="ck_short_ai_metadata",
        ),
        CheckConstraint(
            "(status = 'processing' AND claim_token IS NOT NULL AND "
            "claimed_at IS NOT NULL) OR (status <> 'processing' AND "
            "claim_token IS NULL)",
            name="ck_short_ai_claim",
        ),
        CheckConstraint(
            "(status IN ('ready', 'unavailable')) = (completed_at IS NOT NULL)",
            name="ck_short_ai_completion",
        ),
        CheckConstraint(
            "(status = 'ready' AND provisional_score IS NOT NULL AND "
            "criterion_points IS NOT NULL AND jsonb_typeof(criterion_points) = 'array' "
            "AND strengths IS NOT NULL AND improvements IS NOT NULL AND "
            "model IS NOT NULL AND input_tokens IS NOT NULL AND input_tokens > 0 "
            "AND output_tokens IS NOT NULL AND output_tokens BETWEEN 1 AND 350) OR "
            "(status <> 'ready' AND provisional_score IS NULL AND "
            "criterion_points IS NULL AND strengths IS NULL AND improvements IS NULL "
            "AND model IS NULL AND input_tokens IS NULL AND output_tokens IS NULL)",
            name="ck_short_ai_result",
        ),
        Index("ix_short_ai_status_created", "status", "created_at"),
    )

    # The existing submitted response is unique per attempt/pinned version.
    # No separate rubric version exists: the question version IS that version.
    attempt_id: UUID = Field(primary_key=True)
    question_version_id: UUID = Field(primary_key=True)
    status: str = Field(default="pending", max_length=16, nullable=False)
    rubric_snapshot: list = Field(sa_type=JSONB, nullable=False)
    max_points: int = Field(nullable=False)
    input_digest: str = Field(max_length=64, nullable=False)
    provider: str = Field(default="openai", max_length=16, nullable=False)
    requested_model: str = Field(max_length=64, nullable=False)
    prompt_version: str = Field(max_length=64, nullable=False)
    model: str | None = Field(default=None, max_length=64)
    provisional_score: int | None = Field(default=None)
    criterion_points: list | None = Field(
        default=None, sa_column=Column(JSONB(none_as_null=True), nullable=True)
    )
    strengths: str | None = Field(default=None, max_length=600)
    improvements: str | None = Field(default=None, max_length=600)
    input_tokens: int | None = Field(default=None)
    output_tokens: int | None = Field(default=None)
    claim_token: UUID | None = Field(default=None)
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_type=DateTime(timezone=True),
        nullable=False,
        sa_column_kwargs={"server_default": func.now()},
    )
    claimed_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))
    completed_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))
