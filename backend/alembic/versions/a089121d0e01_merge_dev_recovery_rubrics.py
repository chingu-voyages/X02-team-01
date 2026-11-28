"""Merge the recovery and rubric heads present on the deployed dev branch.

Revision ID: a089121d0e01
Revises: e089a1b2c3d4, f7a2b9c4d6e8
"""

from collections.abc import Sequence

revision: str = "a089121d0e01"
down_revision: str | Sequence[str] | None = ("e089a1b2c3d4", "f7a2b9c4d6e8")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Alembic applies any missing parent before reaching this merge point.
    # Recovery adds an attempt revision; rubrics add their separate schema.
    # Preserve both existing revisions and data; no additional DDL is needed.
    pass


def downgrade() -> None:
    # Splitting this merge point changes only Alembic's version bookkeeping.
    # This does not make downgrading either parent's schema/data safe.
    pass
