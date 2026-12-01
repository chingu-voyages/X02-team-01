"""merge JHEP-111 audit log and JHEP-225 question mix

Revision ID: c18887801099
Revises: c111a1d10e01, e225b1c2d3e4
Create Date: 2026-11-29 00:35:22.913012

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "c18887801099"
down_revision: str | Sequence[str] | None = ("c111a1d10e01", "e225b1c2d3e4")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
