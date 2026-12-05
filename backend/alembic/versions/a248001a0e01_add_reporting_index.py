"""Add partial index for completed-attempt reporting.

Revision ID: a248001a0e01
Revises: c194222a0e01
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a248001a0e01"
down_revision: str | Sequence[str] | None = "c194222a0e01"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_exam_attempts_submitted_at",
        "exam_attempts",
        ["submitted_at"],
        postgresql_where=sa.text("status = 'submitted'"),
    )


def downgrade() -> None:
    op.drop_index(
        "ix_exam_attempts_submitted_at",
        table_name="exam_attempts",
    )
