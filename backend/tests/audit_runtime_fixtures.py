"""Shared test plumbing for newly mandatory audit persistence.

Older domain tests create a deliberately limited subset of SQLModel tables.
Provision the additive audit table too, without bypassing any audit writer or
permission guard. A separate isolated fallback DB handles pre-dependency errors
and existing token-only tests whose account store is a read-only test double.
"""

import pytest
from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.api import audit_route
from app.models.audit_log import AuditLogEvent


@pytest.fixture(autouse=True)
def isolated_audit_storage(monkeypatch):
    def include_audit_table(_metadata, connection, **_kwargs):
        AuditLogEvent.__table__.create(connection, checkfirst=True)

    event.listen(SQLModel.metadata, "after_create", include_audit_table)
    fallback = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    AuditLogEvent.__table__.create(fallback)
    monkeypatch.setattr(audit_route, "_new_failure_session", lambda: Session(fallback))
    try:
        yield
    finally:
        event.remove(SQLModel.metadata, "after_create", include_audit_table)
        fallback.dispose()
