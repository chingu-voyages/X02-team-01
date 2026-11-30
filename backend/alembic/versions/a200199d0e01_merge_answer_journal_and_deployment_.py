"""merge answer journal and deployment history

Revision ID: a200199d0e01
Revises: a199225d0e01, f200a1b2c3d4
Create Date: 2026-11-29 14:42:17.743525

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "a200199d0e01"
down_revision: str | Sequence[str] | None = ("a199225d0e01", "f200a1b2c3d4")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
