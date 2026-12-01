"""Add the server-owned administrator audit log (JHEP-111).

Revision ID: c111a1d10e01
Revises: a12089d0e111
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c111a1d10e01"
down_revision: str | Sequence[str] | None = "a12089d0e111"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "audit_log_events",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("action", sa.String(40), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("target_type", sa.String(16), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=True),
        sa.Column("outcome", sa.String(10), nullable=False),
        sa.Column("result_code", sa.String(24), nullable=False),
        sa.CheckConstraint(
            "action IN ('account.role_changed', 'question.created', 'question.edited', "
            "'question.submitted', 'question.review_started', 'question.approved', "
            "'question.rejected', 'question.published', 'question.retired')",
            name="ck_audit_log_action",
        ),
        sa.CheckConstraint(
            "(action = 'account.role_changed' AND target_type = 'account') OR "
            "(action LIKE 'question.%' AND target_type = 'question')",
            name="ck_audit_log_target_type",
        ),
        sa.CheckConstraint(
            "(outcome = 'success' AND result_code IN ('completed', 'unchanged')) OR "
            "(outcome = 'failure' AND result_code IN ('unauthenticated', 'forbidden', "
            "'validation_failed', 'not_found', 'conflict', 'operation_failed'))",
            name="ck_audit_log_outcome_result",
        ),
        sa.CheckConstraint(
            "outcome != 'success' OR (actor_id IS NOT NULL AND target_id IS NOT NULL)",
            name="ck_audit_log_success_ids",
        ),
    )
    op.create_index("ix_audit_log_time_id", "audit_log_events", ["occurred_at", "id"])
    op.create_index(
        "ix_audit_log_actor_time_id",
        "audit_log_events",
        ["actor_id", "occurred_at", "id"],
    )
    op.create_index(
        "ix_audit_log_action_time_id",
        "audit_log_events",
        ["action", "occurred_at", "id"],
    )


def downgrade() -> None:
    raise RuntimeError(
        "Audit log retention prevents destructive downgrade. "
        "Use an approved recovery plan and a verified backup."
    )
