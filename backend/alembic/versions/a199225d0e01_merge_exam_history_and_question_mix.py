"""merge exam history and question mix

Revision ID: a199225d0e01
Revises: b199a12089d0, e225b1c2d3e4
Create Date: 2026-11-29 14:32:39.952458

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "a199225d0e01"
down_revision: str | Sequence[str] | None = ("b199a12089d0", "e225b1c2d3e4")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
