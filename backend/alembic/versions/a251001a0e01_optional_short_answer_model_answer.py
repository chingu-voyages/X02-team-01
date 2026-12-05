"""Allow optional short-answer model answers (JHEP-251).

Revision ID: a251001a0e01
Revises: a248001a0e01
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a251001a0e01"
down_revision: str | Sequence[str] | None = "a248001a0e01"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column(
        "text_answer_keys",
        "expected_answer",
        existing_type=sa.Text(),
        nullable=True,
    )


def downgrade() -> None:
    # PostgreSQL rejects this if NULL answers exist.
    # Never fabricate or delete model answers during rollback.
    op.alter_column(
        "text_answer_keys",
        "expected_answer",
        existing_type=sa.Text(),
        nullable=False,
    )
