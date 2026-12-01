"""Add independent, durable short-answer AI dispatch reservations.

Revision ID: c194222a0e01
Revises: c194221a0e01
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c194222a0e01"
down_revision: str | Sequence[str] | None = "c194221a0e01"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "short_answer_ai_dispatches",
        sa.Column("attempt_id", sa.Uuid(), nullable=False),
        sa.Column("question_version_id", sa.Uuid(), nullable=False),
        sa.Column("learner_id", sa.Uuid(), nullable=False),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reserved_microusd", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("attempt_id", "question_version_id"),
        sa.CheckConstraint(
            "reserved_microusd IN (0, 1175)", name="ck_short_ai_dispatch_cost"
        ),
    )
    op.create_index(
        "ix_short_ai_dispatch_time", "short_answer_ai_dispatches", ["dispatched_at"]
    )
    op.create_index(
        "ix_short_ai_dispatch_learner_time",
        "short_answer_ai_dispatches",
        ["learner_id", "dispatched_at"],
    )


def downgrade() -> None:
    raise RuntimeError("Unsafe AI dispatch downgrade; preserve spending history")
