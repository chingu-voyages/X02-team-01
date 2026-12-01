"""merge JHEP-111 audit and dev migration heads

Revision ID: 11c527d8e003
Revises: a200199d0e01, c18887801099
Create Date: 2026-11-30 13:31:43.082482

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "11c527d8e003"
down_revision: str | Sequence[str] | None = ("a200199d0e01", "c18887801099")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
