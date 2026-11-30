"""Preserve attempt display names independently of later catalog edits.

Revision ID: b199a12089d0
Revises: a12089d0e111
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b199a12089d0"
down_revision: str | Sequence[str] | None = "a12089d0e111"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "exam_attempts", sa.Column("exam_name_snapshot", sa.String(255), nullable=True)
    )
    op.add_column(
        "exam_attempts",
        sa.Column("certification_name_snapshot", sa.String(255), nullable=True),
    )
    # Existing attempts have no older title snapshot. Preserve only the best
    # available name at migration time; never infer a missing exam identity.
    op.execute(
        sa.text(
            "UPDATE exam_attempts AS a SET certification_name_snapshot = c.name "
            "FROM certifications AS c WHERE a.certification_id = c.id"
        )
    )
    op.execute(
        sa.text(
            "UPDATE exam_attempts AS a SET exam_name_snapshot = e.name "
            "FROM practice_exams AS e WHERE a.practice_exam_id = e.id "
            "AND a.certification_id = e.certification_id"
        )
    )


def downgrade() -> None:
    # Dropping these columns loses historical display names permanently.
    # Follow the project's forward-only historical migration policy.
    raise RuntimeError(
        "Unsafe attempt name snapshot downgrade; restore a verified pre-upgrade backup"
    )
