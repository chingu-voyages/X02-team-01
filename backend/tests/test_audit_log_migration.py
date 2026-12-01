"""Exercise actual migration DDL without importing the application."""

import importlib.util
from io import StringIO
from pathlib import Path
from uuid import uuid4

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

MIGRATION = (
    Path(__file__).resolve().parents[1]
    / "alembic/versions/c111a1d10e01_add_admin_audit_log.py"
)


def load_migration():
    spec = importlib.util.spec_from_file_location("jhep111_migration", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def database():
    engine = sa.create_engine("sqlite://")
    with engine.connect() as connection:
        # An existing audit table must survive unchanged.
        connection.exec_driver_sql(
            "CREATE TABLE role_change_audit (id INTEGER PRIMARY KEY)"
        )
        connection.exec_driver_sql("INSERT INTO role_change_audit (id) VALUES (1)")
        with Operations.context(MigrationContext.configure(connection)):
            load_migration().upgrade()
        connection.commit()
        yield connection
    engine.dispose()


def values(**overrides):
    row = {
        "id": uuid4(),
        "action": "account.role_changed",
        "actor_id": uuid4(),
        "target_type": "account",
        "target_id": uuid4(),
        "outcome": "success",
        "result_code": "completed",
    }
    row.update(overrides)
    return row


def table_for(connection):
    # Reflecting SQLite UUID columns loses SQLAlchemy's Uuid type adapter.
    # Assign it explicitly so these tests also validate the Python UUID input.
    table = sa.Table("audit_log_events", sa.MetaData(), autoload_with=connection)
    for name in ("id", "actor_id", "target_id"):
        table.c[name].type = sa.Uuid()
    return table


def test_upgrade_preserves_existing_role_audit(database):
    assert (
        database.exec_driver_sql("SELECT COUNT(*) FROM role_change_audit").scalar_one()
        == 1
    )


def test_schema_has_only_approved_fields_and_no_cascades(database):
    inspector = sa.inspect(database)
    assert {column["name"] for column in inspector.get_columns("audit_log_events")} == {
        "id",
        "occurred_at",
        "action",
        "actor_id",
        "target_type",
        "target_id",
        "outcome",
        "result_code",
    }
    assert inspector.get_foreign_keys("audit_log_events") == []
    assert {index["name"] for index in inspector.get_indexes("audit_log_events")} == {
        "ix_audit_log_time_id",
        "ix_audit_log_actor_time_id",
        "ix_audit_log_action_time_id",
    }


def test_timestamp_has_server_default(database):
    table = table_for(database)
    database.execute(table.insert().values(**values()))
    stamp = database.execute(sa.select(table.c.occurred_at)).scalar_one()
    assert stamp is not None


@pytest.mark.parametrize(
    "overrides",
    [
        {"action": "unapproved.action"},
        {"target_type": "question"},
        {"outcome": "failure"},
        {"result_code": "forbidden"},
        {"actor_id": None},
        {"target_id": None},
        {"result_code": "sensitive raw text"},
    ],
)
def test_database_rejects_invalid_rows_even_without_pydantic(database, overrides):
    table = table_for(database)
    with pytest.raises(sa.exc.IntegrityError):
        database.execute(table.insert().values(**values(**overrides)))
    database.rollback()


def test_unknown_failed_ids_are_permitted(database):
    table = table_for(database)
    database.execute(
        table.insert().values(
            **values(
                actor_id=None,
                target_id=None,
                outcome="failure",
                result_code="unauthenticated",
            )
        )
    )
    assert (
        database.execute(sa.select(sa.func.count()).select_from(table)).scalar_one()
        == 1
    )


def test_primary_key_prevents_duplicate_attempt_rows(database):
    table = table_for(database)
    row = values()
    database.execute(table.insert().values(**row))
    database.commit()
    with pytest.raises(sa.exc.IntegrityError):
        database.execute(table.insert().values(**row))
    database.rollback()
    assert (
        database.execute(sa.select(sa.func.count()).select_from(table)).scalar_one()
        == 1
    )


def test_postgresql_ddl_uses_native_uuid_and_timezone():
    output = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": output}
    )
    with Operations.context(context):
        load_migration().upgrade()
    sql = output.getvalue()
    assert "TIMESTAMP WITH TIME ZONE" in sql
    assert "UUID" in sql
    assert "CREATE TABLE audit_log_events" in sql
    assert "DROP TABLE" not in sql


def test_destructive_downgrade_is_blocked():
    with pytest.raises(RuntimeError, match="Audit log retention"):
        load_migration().downgrade()
