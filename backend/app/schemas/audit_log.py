"""Closed, content-free audit contracts for JHEP-111.

These are internal server contracts, not a public event-writing endpoint.
Never add arbitrary metadata, request bodies, or exception messages here.
"""

from datetime import UTC, date, datetime
from enum import StrEnum
from typing import Self
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class AuditAction(StrEnum):
    ACCOUNT_ROLE_CHANGED = "account.role_changed"
    QUESTION_CREATED = "question.created"
    QUESTION_EDITED = "question.edited"
    QUESTION_SUBMITTED = "question.submitted"
    QUESTION_REVIEW_STARTED = "question.review_started"
    QUESTION_APPROVED = "question.approved"
    QUESTION_REJECTED = "question.rejected"
    QUESTION_PUBLISHED = "question.published"
    QUESTION_RETIRED = "question.retired"
    IMPORT_COMMITTED = "question_import.committed"
    IMPORT_PUBLISHED = "question_import.published"


class AuditTargetType(StrEnum):
    ACCOUNT = "account"
    QUESTION = "question"
    IMPORT_BATCH = "import_batch"


class AuditOutcome(StrEnum):
    SUCCESS = "success"
    FAILURE = "failure"


class AuditResultCode(StrEnum):
    COMPLETED = "completed"
    UNCHANGED = "unchanged"
    UNAUTHENTICATED = "unauthenticated"
    FORBIDDEN = "forbidden"
    VALIDATION_FAILED = "validation_failed"
    NOT_FOUND = "not_found"
    CONFLICT = "conflict"
    OPERATION_FAILED = "operation_failed"


SUCCESS_CODES = frozenset({AuditResultCode.COMPLETED, AuditResultCode.UNCHANGED})


class AuditEventInput(BaseModel):
    """One server-generated event ID per action attempt.

    Unknown actors/targets are null on failed attempts; never invent IDs or
    persist an untrusted raw identifier. Reuse the same object/ID when staging
    the same attempt, not a freshly generated ID for a duplicate write.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: UUID = Field(default_factory=uuid4)
    occurred_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    action: AuditAction
    actor_id: UUID | None
    target_type: AuditTargetType
    target_id: UUID | None
    outcome: AuditOutcome
    result_code: AuditResultCode

    @field_validator("occurred_at")
    @classmethod
    def normalize_utc(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Audit timestamps must include a timezone")
        return value.astimezone(UTC)

    @model_validator(mode="after")
    def validate_event(self) -> Self:
        if self.action == AuditAction.ACCOUNT_ROLE_CHANGED:
            expected_target = AuditTargetType.ACCOUNT
        elif self.action in (
            AuditAction.IMPORT_COMMITTED,
            AuditAction.IMPORT_PUBLISHED,
        ):
            expected_target = AuditTargetType.IMPORT_BATCH
        else:
            expected_target = AuditTargetType.QUESTION
        if self.target_type != expected_target:
            raise ValueError("Action and target type do not match")
        succeeded = self.outcome == AuditOutcome.SUCCESS
        if succeeded != (self.result_code in SUCCESS_CODES):
            raise ValueError("Outcome and result code do not match")
        if succeeded and (self.actor_id is None or self.target_id is None):
            raise ValueError("Successful events require actor and target IDs")
        return self


class AuditLogQuery(BaseModel):
    """Inclusive UTC calendar dates and bounded server-side pagination."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    date_from: date | None = None
    date_to: date | None = None
    action: AuditAction | None = None
    actor_id: UUID | None = None
    actor_search: str | None = Field(default=None, max_length=255)
    outcome: AuditOutcome | None = None
    limit: int = Field(default=25, ge=1, le=100)
    offset: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def validate_date_range(self) -> Self:
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("Start date cannot be after end date")
        return self


class AuditLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: UUID
    occurred_at: datetime
    action: AuditAction
    actor_id: UUID | None
    target_type: AuditTargetType
    target_id: UUID | None
    outcome: AuditOutcome
    result_code: AuditResultCode

    # Current account names resolved only for the administrator read response.
    # Neither field is part of the persisted event or write contract.
    actor_name: str | None = None
    target_account_name: str | None = None
    # Current read-side context only; never historical role/status snapshots.
    actor_current_role: str | None = None
    question_certification_name: str | None = None
    question_category_name: str | None = None
    question_current_type: str | None = None

    @field_validator("occurred_at")
    @classmethod
    def serialize_utc(cls, value: datetime) -> datetime:
        # SQLite drops timezone metadata on reads. All writes are UTC.
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.astimezone(UTC)


class AuditLogPage(BaseModel):
    items: list[AuditLogItem]
    total: int
    limit: int
    offset: int
    has_more: bool
