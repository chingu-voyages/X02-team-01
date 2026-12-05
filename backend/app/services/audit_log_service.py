"""Audit persistence and queries; transaction ownership stays with the caller."""

from datetime import UTC, datetime, time

from sqlalchemy import or_
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, col, func, select

from app.models.audit_log import AuditLogEvent
from app.models.user import User
from app.schemas.audit_log import (
    AuditEventInput,
    AuditLogItem,
    AuditLogPage,
    AuditLogQuery,
)


class AuditWriteError(RuntimeError):
    """The required audit record could not be written; do not claim success."""


def record_audit_event(session: Session, event: AuditEventInput) -> AuditLogEvent:
    """Stage and flush exactly one typed event, WITHOUT committing.

    Success events belong to the same transaction as their business mutation.
    The caller must roll back on AuditWriteError. A failed action's event must
    be written only AFTER the failed business transaction has been rolled back,
    in a new transaction. Never catch-and-ignore this exception.

    Checkpoint 1 does not yet wire this function into mutation workflows.
    """
    if not isinstance(event, AuditEventInput):
        raise TypeError("AuditEventInput is required")
    # Revalidate raw fields before serialization; copied models
    # can contain values that bypassed Pydantic validation.
    validated = AuditEventInput.model_validate(dict(event))
    record = AuditLogEvent.model_validate(validated.model_dump())
    try:
        session.add(record)
        session.flush()
    except SQLAlchemyError:
        # The exception is deliberately not persisted or logged: it may include
        # SQL parameters, private content, or connection information.
        raise AuditWriteError("Required audit recording is unavailable") from None
    return record


def list_audit_events(session: Session, query: AuditLogQuery) -> AuditLogPage:
    statement = select(AuditLogEvent)
    count_statement = select(func.count(AuditLogEvent.id))
    filters = []

    if query.date_from is not None:
        filters.append(
            AuditLogEvent.occurred_at
            >= datetime.combine(query.date_from, time.min, tzinfo=UTC)
        )
    if query.date_to is not None:
        filters.append(
            AuditLogEvent.occurred_at
            <= datetime.combine(query.date_to, time.max, tzinfo=UTC)
        )
    if query.action is not None:
        filters.append(AuditLogEvent.action == query.action.value)
    if query.actor_id is not None:
        filters.append(AuditLogEvent.actor_id == query.actor_id)
    # Match the actual actor, not the affected account. Apply this predicate
    # before both the count and page query; no per-row lookup or client filtering.
    search = (query.actor_search or "").strip().lower()
    if search:
        matching_actors = select(User.id).where(
            or_(
                func.lower(User.full_name).contains(search, autoescape=True),
                func.lower(User.email).contains(search, autoescape=True),
            )
        )
        filters.append(col(AuditLogEvent.actor_id).in_(matching_actors))
    if query.outcome is not None:
        filters.append(AuditLogEvent.outcome == query.outcome.value)

    if filters:
        statement = statement.where(*filters)
        count_statement = count_statement.where(*filters)

    total = session.exec(count_statement).one()
    rows = session.exec(
        statement.order_by(AuditLogEvent.occurred_at.desc(), AuditLogEvent.id.desc())
        .offset(query.offset)
        .limit(query.limit)
    ).all()
    items = [AuditLogItem.model_validate(row) for row in rows]
    return AuditLogPage(
        items=items,
        total=total,
        limit=query.limit,
        offset=query.offset,
        has_more=query.offset + len(items) < total,
    )
