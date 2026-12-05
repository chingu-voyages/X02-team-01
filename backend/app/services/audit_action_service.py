"""Atomic audit boundary for the explicitly registered HTTP actions (JHEP-111).

Existing domain services may call commit(). A child Session joins the request's
already-open connection with rollback_only, so those commits flush but cannot
commit the outer transaction. Only this boundary commits the business change and
its success record together. No engine/global Session hooks are installed.
"""

import logging
from collections.abc import Callable
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import event
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.schemas.audit_log import (
    AuditAction,
    AuditEventInput,
    AuditOutcome,
    AuditResultCode,
    AuditTargetType,
)


class AuditUnavailableError(RuntimeError):
    """The action could not be safely completed with its required audit record."""


class AuditCommitUncertainError(AuditUnavailableError):
    """A commit was attempted; the caller must not claim that nothing changed."""


@dataclass(frozen=True)
class ActionSpec:
    action: AuditAction
    target_type: AuditTargetType
    path_parameter: str | None = None


# Explicit endpoint identities, not substring matching on arbitrary URLs.
# Changes-requested and grading permissions need a separate vocabulary decision.
ACTION_SPECS = {
    "change_account_role": ActionSpec(
        AuditAction.ACCOUNT_ROLE_CHANGED, AuditTargetType.ACCOUNT, "user_id"
    ),
    "create_draft_question": ActionSpec(
        AuditAction.QUESTION_CREATED, AuditTargetType.QUESTION
    ),
    "edit_managed_question": ActionSpec(
        AuditAction.QUESTION_EDITED, AuditTargetType.QUESTION, "question_id"
    ),
    "submit_question": ActionSpec(
        AuditAction.QUESTION_SUBMITTED, AuditTargetType.QUESTION, "question_id"
    ),
    "start_question_review_endpoint": ActionSpec(
        AuditAction.QUESTION_REVIEW_STARTED, AuditTargetType.QUESTION, "question_id"
    ),
    "publish_managed_question": ActionSpec(
        AuditAction.QUESTION_PUBLISHED, AuditTargetType.QUESTION, "question_id"
    ),
    "reject_managed_question": ActionSpec(
        AuditAction.QUESTION_REJECTED, AuditTargetType.QUESTION, "question_id"
    ),
    "retire_managed_question": ActionSpec(
        AuditAction.QUESTION_RETIRED, AuditTargetType.QUESTION, "question_id"
    ),
    "commit_question_import": ActionSpec(
        AuditAction.IMPORT_COMMITTED, AuditTargetType.IMPORT_BATCH, "batch_id"
    ),
    "publish_question_import": ActionSpec(
        AuditAction.IMPORT_PUBLISHED, AuditTargetType.IMPORT_BATCH, "batch_id"
    ),
}


@dataclass
class AuditAttempt:
    spec: ActionSpec
    target_id: UUID | None = None
    actor_id: UUID | None = None
    id: UUID = field(default_factory=uuid4)
    occurred_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    session: Session | None = None
    committed: bool = False
    commit_attempted: bool = False
    failure_recorded: bool = False

    def record(self, outcome: AuditOutcome, code: AuditResultCode) -> AuditEventInput:
        return AuditEventInput(
            id=self.id,
            occurred_at=self.occurred_at,
            action=self.spec.action,
            actor_id=self.actor_id,
            target_type=self.spec.target_type,
            target_id=self.target_id,
            outcome=outcome,
            result_code=code,
        )


current_audit_attempt: ContextVar[AuditAttempt | None] = ContextVar(
    "jhep111_audit_attempt", default=None
)


def safe_uuid(value: object) -> UUID | None:
    if isinstance(value, UUID):
        return value
    if not isinstance(value, str):
        return None
    try:
        return UUID(value)
    except ValueError:
        return None


def result_code_for_status(status_code: int) -> AuditResultCode:
    return {
        401: AuditResultCode.UNAUTHENTICATED,
        403: AuditResultCode.FORBIDDEN,
        404: AuditResultCode.NOT_FOUND,
        409: AuditResultCode.CONFLICT,
        400: AuditResultCode.VALIDATION_FAILED,
        422: AuditResultCode.VALIDATION_FAILED,
        428: AuditResultCode.VALIDATION_FAILED,
    }.get(status_code, AuditResultCode.OPERATION_FAILED)


def write_record(session: Session, record: AuditEventInput) -> None:
    # Keep the persistence import out of the pure event/transaction contracts.
    from app.services.audit_log_service import AuditWriteError, record_audit_event

    try:
        record_audit_event(session, record)
    except AuditWriteError:
        raise AuditUnavailableError("Required audit recording is unavailable") from None


def _success_result(attempt: AuditAttempt, result: Any) -> AuditResultCode:
    if attempt.spec.target_type == AuditTargetType.ACCOUNT:
        target_id = safe_uuid(result.user.id)
        unchanged = result.role_before == result.role_after
    elif attempt.spec.target_type == AuditTargetType.IMPORT_BATCH:
        target_id = safe_uuid(result.batch.id)
        if attempt.spec.action == AuditAction.IMPORT_COMMITTED:
            unchanged = result.already_imported is True
        elif attempt.spec.action == AuditAction.IMPORT_PUBLISHED:
            unchanged = result.published_count == 0
        else:
            raise AuditUnavailableError("Unexpected bulk-import audit action")
    else:
        target_id = safe_uuid(result.question_id)
        unchanged = (
            attempt.spec.action == AuditAction.QUESTION_RETIRED
            and result.already_retired is True
        )
    if target_id is None or (
        attempt.target_id is not None and attempt.target_id != target_id
    ):
        raise AuditUnavailableError("Action result did not identify its audited target")
    attempt.target_id = target_id
    return AuditResultCode.UNCHANGED if unchanged else AuditResultCode.COMPLETED


def execute_audited_action(
    parent: Session,
    attempt: AuditAttempt,
    operation: Callable[[Session], Any],
) -> Any:
    """Run a database-only endpoint, retaining its ordinary return value/errors.

    The API's authenticated identity and session must be captured before calling
    this function. Domain services still receive their ordinary Session subclass
    (SQLModel in the application). They cannot commit the enclosing transaction.
    This intentionally does not wrap image storage, uploads, or external effects.
    """
    if not isinstance(parent, Session) or attempt.actor_id is None:
        raise AuditUnavailableError("Authenticated transaction context is missing")
    if attempt.committed or attempt.failure_recorded or attempt.commit_attempted:
        raise AuditUnavailableError("An audit attempt cannot be executed twice")
    if parent.new or parent.dirty or parent.deleted:
        raise AuditUnavailableError("The request transaction has pending changes")
    attempt.session = parent
    original_target = attempt.target_id
    root_transaction = None
    try:
        connection = parent.connection()
        root_transaction = (
            connection.get_nested_transaction() or connection.get_transaction()
        )
        if root_transaction is None or not root_transaction.is_active:
            raise AuditUnavailableError("The request transaction is unavailable")

        with type(parent)(
            bind=connection,
            join_transaction_mode="rollback_only",
            expire_on_commit=False,
        ) as work:

            def check_transaction(_session: Session) -> None:
                # A domain rollback may abort the outer connection transaction.
                # Do not let a later commit escape into a new transaction.
                if (
                    not root_transaction.is_active
                    or (
                        connection.get_nested_transaction()
                        or connection.get_transaction()
                    )
                    is not root_transaction
                ):
                    raise AuditUnavailableError(
                        "The action transaction was interrupted"
                    )

            event.listen(work, "before_commit", check_transaction)
            try:
                result = operation(work)
                check_transaction(work)
                code = _success_result(attempt, result)
                write_record(work, attempt.record(AuditOutcome.SUCCESS, code))
                work.commit()
            finally:
                event.remove(work, "before_commit", check_transaction)

        # The child has flushed the action and the audit row, but neither is
        # durable until this single outer commit succeeds.
        attempt.commit_attempted = True
        try:
            parent.commit()
        except Exception:
            # Do not expose driver text or claim that the action was rolled back:
            # the database may have committed before the connection was lost.
            logging.getLogger(__name__).error(
                "Audited action commit outcome is uncertain"
            )
            raise AuditCommitUncertainError(
                "Action completion could not be confirmed"
            ) from None
        attempt.committed = True
        return result
    except Exception:
        try:
            if (
                not attempt.commit_attempted
                and root_transaction is not None
                and not root_transaction.is_active
            ):
                # A child rollback already ended this transaction.
                # Reset the parent session for failure recording.
                parent.reset()
            else:
                parent.rollback()
        except SQLAlchemyError:
            logging.getLogger(__name__).error(
                "Audited action transaction recovery failed"
            )
            raise AuditUnavailableError(
                "The request transaction is unavailable"
            ) from None
        finally:
            if not attempt.commit_attempted:
                # A newly created question was not committed. Do not retain its
                # rolled-back ID as though the target actually exists.
                attempt.target_id = original_target
        raise


def record_failed_attempt(
    session: Session, attempt: AuditAttempt, code: AuditResultCode
) -> None:
    """Record a refused/failed action only after its business work rolls back.

    Never create a failure record for an uncertain commit: a success event with
    the same ID may already be durable. The 503 response instead tells the caller
    to verify the item and audit log before deciding whether to retry.
    """
    if attempt.committed or attempt.failure_recorded or attempt.commit_attempted:
        return
    try:
        session.rollback()
        write_record(session, attempt.record(AuditOutcome.FAILURE, code))
        session.commit()
        attempt.failure_recorded = True
    except Exception:
        logging.getLogger(__name__).error(
            "Required audit failure recording is unavailable"
        )
        try:
            session.rollback()
        except SQLAlchemyError:
            logging.getLogger(__name__).error(
                "Audit failure recording transaction recovery failed"
            )
        raise AuditUnavailableError(
            "Required failure recording is unavailable"
        ) from None
