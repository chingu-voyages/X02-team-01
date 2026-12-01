"""Opt-in real PostgreSQL tests, isolated in a rollback-only temporary schema."""

import importlib.util
import os
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlmodel import Session

from app.db.session import engine
from app.schemas.audit_log import AuditEventInput, AuditLogQuery
from app.services.audit_log_service import list_audit_events, record_audit_event

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_DB_INTEGRATION") != "1",
    reason="Set RUN_DB_INTEGRATION=1 against local PostgreSQL",
)


@pytest.fixture
def postgres_session():
    if engine.dialect.name != "postgresql":
        pytest.fail("JHEP-111 integration tests require PostgreSQL")
    if engine.url.host not in {"localhost", "127.0.0.1", "::1"}:
        pytest.fail("Refusing to run JHEP-111 database tests against a non-local host")

    path = (
        Path(__file__).resolve().parents[1]
        / "alembic/versions/c111a1d10e01_add_admin_audit_log.py"
    )
    spec = importlib.util.spec_from_file_location("jhep111_pg_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)

    with engine.connect() as connection:
        outer = connection.begin()
        try:
            # The identifier is generated internally from UUID hex, not input.
            schema = f"jhep111_test_{uuid4().hex}"
            connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
            connection.exec_driver_sql(f'SET LOCAL search_path TO "{schema}"')
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()
            with Session(
                bind=connection, join_transaction_mode="create_savepoint"
            ) as session:
                yield session
        finally:
            # Roll back schema creation and every test record; never drop or
            # truncate application tables and never commit the outer transaction.
            outer.rollback()


def event(**overrides):
    values = {
        "action": "account.role_changed",
        "actor_id": uuid4(),
        "target_type": "account",
        "target_id": uuid4(),
        "outcome": "success",
        "result_code": "completed",
        "occurred_at": datetime(2026, 11, 28, 12, tzinfo=UTC),
    }
    values.update(overrides)
    return AuditEventInput(**values)


def test_real_postgres_round_trip_uses_migrated_table(postgres_session):
    created = event()
    record_audit_event(postgres_session, created)
    postgres_session.commit()
    page = list_audit_events(
        postgres_session,
        AuditLogQuery(
            actor_id=created.actor_id, date_from="2026-11-28", date_to="2026-11-28"
        ),
    )
    assert page.total == 1
    assert page.items[0].id == created.id
    assert page.items[0].occurred_at == created.occurred_at


def test_real_postgres_rollback_and_failed_attempt(postgres_session):
    record_audit_event(postgres_session, event())
    postgres_session.rollback()
    assert list_audit_events(postgres_session, AuditLogQuery()).total == 0
    failed = event(outcome="failure", result_code="not_found", target_id=None)
    record_audit_event(postgres_session, failed)
    postgres_session.commit()
    page = list_audit_events(postgres_session, AuditLogQuery(outcome="failure"))
    assert page.total == 1
    assert page.items[0].id == failed.id
