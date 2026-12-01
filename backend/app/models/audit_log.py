"""Minimal, server-owned audit records; no public write/update/delete API.

IDs intentionally have no cascading foreign keys: deleting an account or
question must not delete its audit trail. This is application-level read-only
history, not protection against a privileged database operator.
"""

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, Column, DateTime, Index, String, func
from sqlmodel import Field, SQLModel


class AuditLogEvent(SQLModel, table=True):
    __tablename__ = "audit_log_events"

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    occurred_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )
    action: str = Field(sa_column=Column(String(40), nullable=False))
    actor_id: UUID | None = Field(default=None, nullable=True)
    target_type: str = Field(sa_column=Column(String(16), nullable=False))
    target_id: UUID | None = Field(default=None, nullable=True)
    outcome: str = Field(sa_column=Column(String(10), nullable=False))
    result_code: str = Field(sa_column=Column(String(24), nullable=False))

    __table_args__ = (
        CheckConstraint(
            "action IN ('account.role_changed', 'question.created', 'question.edited', "
            "'question.submitted', 'question.review_started', 'question.approved', "
            "'question.rejected', 'question.published', 'question.retired', "
            "'question_import.committed', 'question_import.published')",
            name="ck_audit_log_action",
        ),
        CheckConstraint(
            "(action = 'account.role_changed' AND target_type = 'account') OR "
            "(action LIKE 'question.%' AND target_type = 'question') OR "
            "(action IN ('question_import.committed', 'question_import.published') "
            "AND target_type = 'import_batch')",
            name="ck_audit_log_target_type",
        ),
        CheckConstraint(
            "(outcome = 'success' AND result_code IN ('completed', 'unchanged')) OR "
            "(outcome = 'failure' AND result_code IN ('unauthenticated', 'forbidden', "
            "'validation_failed', 'not_found', 'conflict', 'operation_failed'))",
            name="ck_audit_log_outcome_result",
        ),
        CheckConstraint(
            "outcome != 'success' OR (actor_id IS NOT NULL AND target_id IS NOT NULL)",
            name="ck_audit_log_success_ids",
        ),
        Index("ix_audit_log_time_id", "occurred_at", "id"),
        Index("ix_audit_log_actor_time_id", "actor_id", "occurred_at", "id"),
        Index("ix_audit_log_action_time_id", "action", "occurred_at", "id"),
    )
