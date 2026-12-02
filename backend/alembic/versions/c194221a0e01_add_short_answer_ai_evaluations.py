"""Add separate, version-pinned provisional short-answer evaluations.

Revision ID: c194221a0e01
Revises: d111b2c3e4f5
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "c194221a0e01"
down_revision: str | Sequence[str] | None = "d111b2c3e4f5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "short_answer_ai_evaluations",
        sa.Column("attempt_id", sa.Uuid(), nullable=False),
        sa.Column("question_version_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("rubric_snapshot", postgresql.JSONB(), nullable=False),
        sa.Column("max_points", sa.Integer(), nullable=False),
        sa.Column("input_digest", sa.String(64), nullable=False),
        sa.Column("provider", sa.String(16), nullable=False),
        sa.Column("requested_model", sa.String(64), nullable=False),
        sa.Column("prompt_version", sa.String(64), nullable=False),
        sa.Column("model", sa.String(64), nullable=True),
        sa.Column("provisional_score", sa.Integer(), nullable=True),
        sa.Column(
            "criterion_points", postgresql.JSONB(none_as_null=True), nullable=True
        ),
        sa.Column("strengths", sa.String(600), nullable=True),
        sa.Column("improvements", sa.String(600), nullable=True),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("claim_token", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("attempt_id", "question_version_id"),
        sa.ForeignKeyConstraint(
            ["attempt_id", "question_version_id"],
            ["exam_responses.attempt_id", "exam_responses.question_version_id"],
            name="fk_short_ai_response",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'processing', 'ready', 'unavailable')",
            name="ck_short_ai_status",
        ),
        sa.CheckConstraint(
            "max_points > 0 AND (provisional_score IS NULL OR "
            "provisional_score BETWEEN 0 AND max_points)",
            name="ck_short_ai_score",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(rubric_snapshot) = 'array' AND "
            "jsonb_array_length(rubric_snapshot) BETWEEN 1 AND 12",
            name="ck_short_ai_rubric",
        ),
        sa.CheckConstraint(
            "length(input_digest) = 64 AND provider = 'openai'",
            name="ck_short_ai_metadata",
        ),
        sa.CheckConstraint(
            "(status = 'processing' AND claim_token IS NOT NULL AND "
            "claimed_at IS NOT NULL) OR (status <> 'processing' AND "
            "claim_token IS NULL)",
            name="ck_short_ai_claim",
        ),
        sa.CheckConstraint(
            "(status IN ('ready', 'unavailable')) = (completed_at IS NOT NULL)",
            name="ck_short_ai_completion",
        ),
        sa.CheckConstraint(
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
    )
    op.create_index(
        "ix_short_ai_status_created",
        "short_answer_ai_evaluations",
        ["status", "created_at"],
    )


def downgrade() -> None:
    # Disabling AI does not need a schema downgrade. Do not discard evidence.
    raise RuntimeError("Unsafe AI evaluation downgrade; preserve provisional history")
