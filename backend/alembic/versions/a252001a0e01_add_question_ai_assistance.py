"""Add version-pinned AI assistance preference (JHEP-252).

Revision ID: a252001a0e01
Revises: a251001a0e01
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a252001a0e01"
down_revision: str | Sequence[str] | None = "a251001a0e01"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "question_versions",
        sa.Column(
            "ai_assistance_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )

    op.execute(
        "UPDATE question_versions "
        "SET ai_assistance_enabled = false "
        "WHERE question_type <> 'short_answer'"
    )


def downgrade() -> None:
    op.drop_column(
        "question_versions",
        "ai_assistance_enabled",
    )
