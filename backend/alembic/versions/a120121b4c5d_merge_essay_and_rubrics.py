"""Merge the JHEP-120 essay and JHEP-121 rubric migration branches.

Revision ID: a120121b4c5d
Revises: e120a6b4c9d2, f7a2b9c4d6e8
"""

from collections.abc import Sequence

revision: str = "a120121b4c5d"
down_revision: str | Sequence[str] | None = ("e120a6b4c9d2", "f7a2b9c4d6e8")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Both parents install the same essay-compatible check constraint.
    # The rubric parent additionally creates its table and Markdown column.
    # No additional schema changes are necessary at the merge point.
    pass


def downgrade() -> None:
    # Downgrading only one parent would remove essay support even while the
    # other parent remains applied. Keep this integration boundary forward-only.
    # Use a verified pre-upgrade backup for a rollback across this boundary.
    raise RuntimeError(
        "Unsafe essay/rubric merge downgrade; restore a verified pre-upgrade backup"
    )
