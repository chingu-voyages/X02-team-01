"""Add owner-derived, version-pinned answer-journal bookmarks.

Revision ID: f200a1b2c3d4
Revises: b199a12089d0
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "f200a1b2c3d4"
down_revision: str | Sequence[str] | None = "b199a12089d0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "saved_questions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("attempt_question_id", sa.Uuid(), nullable=False),
        sa.Column(
            "saved_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(
            ["attempt_question_id"],
            ["exam_attempt_questions.id"],
            name="fk_saved_questions_attempt_question",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "attempt_question_id",
            name="uq_saved_questions_attempt_question",
        ),
    )
    op.create_index(
        "ix_saved_questions_saved_at_id",
        "saved_questions",
        ["saved_at", "id"],
    )


def downgrade() -> None:
    # Only journal data is removed; never touch attempts, responses or grades.
    op.drop_index("ix_saved_questions_saved_at_id", table_name="saved_questions")
    op.drop_table("saved_questions")
