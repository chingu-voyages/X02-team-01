"""Join the recovery revision to the already-applied essay/rubric history.

Revision ID: a089120121de
Revises: a120121b4c5d, e089a1b2c3d4
"""

from collections.abc import Sequence

revision: str = "a089120121de"
down_revision: str | Sequence[str] | None = ("a120121b4c5d", "e089a1b2c3d4")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Both parent histories are required; no repeated DDL or data changes.
    pass


def downgrade() -> None:
    raise RuntimeError(
        "Unsafe recovery/essay merge downgrade; restore a verified pre-upgrade backup"
    )
