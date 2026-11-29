"""JHEP-225: nullable exact question mix, preserving all existing exams.

Revision ID: e225b1c2d3e4
Revises: a12089d0e111
"""

import sqlalchemy as sa

from alembic import op

revision = "e225b1c2d3e4"
down_revision = "a12089d0e111"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "practice_exams", sa.Column("short_answer_count", sa.Integer(), nullable=True)
    )
    op.add_column(
        "practice_exams", sa.Column("essay_count", sa.Integer(), nullable=True)
    )
    op.create_check_constraint(
        "ck_practice_exams_question_mix",
        "practice_exams",
        "(short_answer_count IS NULL AND essay_count IS NULL) OR "
        "(short_answer_count IS NOT NULL AND essay_count IS NOT NULL "
        "AND question_count IS NOT NULL "
        "AND short_answer_count >= 0 AND essay_count >= 0 "
        "AND short_answer_count + essay_count <= question_count)",
    )


def downgrade() -> None:
    # Manual rollback only: dropping these columns loses configured mixes.
    op.drop_constraint(
        "ck_practice_exams_question_mix", "practice_exams", type_="check"
    )
    op.drop_column("practice_exams", "essay_count")
    op.drop_column("practice_exams", "short_answer_count")
