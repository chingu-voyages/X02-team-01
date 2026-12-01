"""Closed import audit vocabulary, database constraints, and migration coverage."""

import importlib.util
import os
from io import StringIO
from pathlib import Path
from uuid import uuid4

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from pydantic import ValidationError
from sqlmodel import Session, create_engine

from app.models.audit_log import AuditLogEvent
from app.schemas.audit_log import AuditAction, AuditEventInput, AuditTargetType
from app.services import audit_action_service as audit_service

VERSIONS = Path(__file__).resolve().parents[1] / "alembic/versions"
NEW_MIGRATION = VERSIONS / "d111b2c3e4f5_add_bulk_import_audit_actions.py"
OLD_MIGRATION = VERSIONS / "c111a1d10e01_add_admin_audit_log.py"


def load_migration(path):
    spec = importlib.util.spec_from_file_location(f"jhep111_{path.stem}", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def event_data(**overrides):
    data = {
        "action": AuditAction.IMPORT_COMMITTED,
        "actor_id": uuid4(),
        "target_id": uuid4(),
        "target_type": AuditTargetType.IMPORT_BATCH,
        "outcome": "success",
        "result_code": "completed",
    }
    data.update(overrides)
    return data


@pytest.mark.parametrize(
    "action", [AuditAction.IMPORT_COMMITTED, AuditAction.IMPORT_PUBLISHED]
)
def test_import_events_require_import_batch_targets(action):
    created = AuditEventInput(**event_data(action=action))
    assert created.action == action
    assert created.target_type == "import_batch"
    assert set(created.model_dump()) == {
        "id",
        "occurred_at",
        "action",
        "actor_id",
        "target_type",
        "target_id",
        "outcome",
        "result_code",
    }
    for invalid_target in ("question", "account"):
        with pytest.raises(ValidationError):
            AuditEventInput(**event_data(action=action, target_type=invalid_target))


def test_only_two_specific_import_actions_are_supported():
    for invalid_action in (
        "question_import.uploaded",
        "question_import.deleted",
        "import.committed",
    ):
        with pytest.raises(ValidationError):
            AuditEventInput(**event_data(action=invalid_action))


@pytest.mark.parametrize(
    "field", ["private_answer", "raw_payload", "filename", "error_text"]
)
def test_import_events_cannot_carry_payloads_or_secrets(field):
    with pytest.raises(ValidationError):
        AuditEventInput(**event_data(**{field: "secret"}))


def test_attempt_specs_match_two_database_only_import_routes():
    expected = {
        "commit_question_import": AuditAction.IMPORT_COMMITTED,
        "publish_question_import": AuditAction.IMPORT_PUBLISHED,
    }
    for name, action in expected.items():
        spec = audit_service.ACTION_SPECS[name]
        assert spec.action == action
        assert spec.target_type == AuditTargetType.IMPORT_BATCH
        assert spec.path_parameter == "batch_id"


def test_current_metadata_rejects_wrong_type_or_unknown_action():
    engine = create_engine("sqlite://")
    AuditLogEvent.__table__.create(engine)
    try:
        with Session(engine) as session:
            valid = AuditEventInput(**event_data())
            session.add(AuditLogEvent.model_validate(valid.model_dump()))
            session.commit()
            assert session.scalar(sa.select(sa.func.count(AuditLogEvent.id))) == 1
            for action, target_type in [
                ("question_import.committed", "question"),
                ("question.created", "import_batch"),
                ("question_import.uploaded", "import_batch"),
            ]:
                session.add(
                    AuditLogEvent(
                        action=action,
                        target_type=target_type,
                        actor_id=uuid4(),
                        target_id=uuid4(),
                        outcome="success",
                        result_code="completed",
                    )
                )
                with pytest.raises(sa.exc.IntegrityError):
                    session.commit()
                session.rollback()
            assert session.scalar(sa.select(sa.func.count(AuditLogEvent.id))) == 1
    finally:
        engine.dispose()


def test_postgres_migration_ddl_only_changes_closed_constraints():
    migration = load_migration(NEW_MIGRATION)
    assert migration.revision == "d111b2c3e4f5"
    assert migration.down_revision == "11c527d8e003"
    buffer = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": buffer}
    )
    with Operations.context(context):
        migration.upgrade()
    sql = buffer.getvalue()
    assert sql.count("DROP CONSTRAINT") == 2
    assert sql.count("ADD CONSTRAINT") == 2
    assert "question_import.committed" in sql
    assert "question_import.published" in sql
    assert "import_batch" in sql
    assert "DROP TABLE" not in sql
    assert "DELETE FROM" not in sql
    assert "ALTER COLUMN" not in sql
    with pytest.raises(RuntimeError, match="audit downgrade"):
        migration.downgrade()


@pytest.mark.skipif(
    os.getenv("RUN_DB_INTEGRATION") != "1",
    reason="Run against an explicitly configured local PostgreSQL database",
)
def test_real_postgres_migration_preserves_existing_events():
    from app.db.session import engine

    if engine.dialect.name != "postgresql" or engine.url.host not in {
        "localhost",
        "127.0.0.1",
        "::1",
    }:
        pytest.fail("Refusing audit migration test on a non-local PostgreSQL host")
    with engine.connect() as connection:
        outer = connection.begin()
        try:
            schema = f"jhep111_import_migrate_{uuid4().hex}"
            connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
            connection.exec_driver_sql(f'SET LOCAL search_path TO "{schema}"')
            with Operations.context(MigrationContext.configure(connection)):
                load_migration(OLD_MIGRATION).upgrade()
            table = sa.Table(
                "audit_log_events", sa.MetaData(), autoload_with=connection
            )
            for key in ("id", "actor_id", "target_id"):
                table.c[key].type = sa.Uuid()
            legacy_id = uuid4()
            connection.execute(
                table.insert().values(
                    id=legacy_id,
                    action="account.role_changed",
                    actor_id=uuid4(),
                    target_type="account",
                    target_id=uuid4(),
                    outcome="success",
                    result_code="completed",
                )
            )
            with Operations.context(MigrationContext.configure(connection)):
                load_migration(NEW_MIGRATION).upgrade()
            connection.execute(
                table.insert().values(
                    id=uuid4(),
                    action="question_import.committed",
                    actor_id=uuid4(),
                    target_type="import_batch",
                    target_id=uuid4(),
                    outcome="success",
                    result_code="completed",
                )
            )
            assert connection.scalar(sa.select(sa.func.count()).select_from(table)) == 2
            assert (
                connection.scalar(
                    sa.select(sa.func.count())
                    .select_from(table)
                    .where(table.c.id == legacy_id)
                )
                == 1
            )
        finally:
            outer.rollback()
