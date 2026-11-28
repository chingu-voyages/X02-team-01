"""Join the applied essay/recovery integration and deployed dev hotfix.

Revision ID: a12089d0e111
Revises: a089120121de, a089121d0e01
"""

from collections.abc import Sequence

revision: str = "a12089d0e111"
down_revision: str | Sequence[str] | None = ("a089120121de", "a089121d0e01")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # All schema changes belong to the original migrations. Alembic applies
    # only the missing ancestors before merging the version-table entries.
    pass


def downgrade() -> None:
    raise RuntimeError(
        "Unsafe essay/deployment merge downgrade; restore a verified pre-upgrade backup"
    )
