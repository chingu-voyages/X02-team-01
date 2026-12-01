"""Allow one audit event per bulk import commit or publish attempt (JHEP-111).

Revision ID: d111b2c3e4f5
Revises: 11c527d8e003

This only widens the closed action/target CHECK constraints. Existing audit
records remain unchanged; there are no new columns or destructive operations.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "d111b2c3e4f5"
down_revision: str | Sequence[str] | None = "11c527d8e003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("ck_audit_log_action", "audit_log_events", type_="check")
    op.drop_constraint("ck_audit_log_target_type", "audit_log_events", type_="check")
    op.create_check_constraint(
        "ck_audit_log_action",
        "audit_log_events",
        "action IN ('account.role_changed', 'question.created', 'question.edited', "
        "'question.submitted', 'question.review_started', 'question.approved', "
        "'question.rejected', 'question.published', 'question.retired', "
        "'question_import.committed', 'question_import.published')",
    )
    op.create_check_constraint(
        "ck_audit_log_target_type",
        "audit_log_events",
        "(action = 'account.role_changed' AND target_type = 'account') OR "
        "(action LIKE 'question.%' AND target_type = 'question') OR "
        "(action IN ('question_import.committed', 'question_import.published') "
        "AND target_type = 'import_batch')",
    )


def downgrade() -> None:
    # After any import event is written, the previous constraints would reject
    # it. A destructive downgrade would delete evidence or leave invalid rows.
    raise RuntimeError(
        "Unsafe bulk-import audit downgrade. Preserve audit history and "
        "restore a verified backup under an approved recovery plan."
    )
