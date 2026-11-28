"""Validate the JHEP-199 migration graph and real legacy-row backfill."""

import os
from importlib.util import module_from_spec, spec_from_file_location
from uuid import uuid4

import pytest
from sqlalchemy import text
from test_deployment_migration_graph import migration_graph as migration_graph

from alembic.migration import MigrationContext
from alembic.operations import Operations
from app.db.session import engine

REVISION = "b199a12089d0"
PARENT = "a12089d0e111"


def test_snapshot_revision_extends_existing_single_head(migration_graph):
    graph, _ = migration_graph
    assert len(graph.heads) == 1
    assert graph.get_revision(REVISION).down_revision == PARENT
    assert REVISION in {
        row.revision for row in graph.iterate_revisions("heads", "base")
    }
    pending = list(graph.iterate_revisions(REVISION, PARENT))
    assert [row.revision for row in pending] == [REVISION]


def test_snapshot_backfill_preserves_legacy_identity_and_results(migration_graph):
    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("PostgreSQL integration tests are opt-in")
    if engine.url.get_backend_name() != "postgresql":
        pytest.fail("PostgreSQL integration tests require PostgreSQL")
    if engine.url.host not in ("localhost", "127.0.0.1", None):
        pytest.fail("Refusing integration tests on a remote PostgreSQL host")

    _, paths = migration_graph
    spec = spec_from_file_location("attempt_name_snapshot", paths[REVISION])
    assert spec is not None and spec.loader is not None
    migration = module_from_spec(spec)
    spec.loader.exec_module(migration)
    schema = f"jhep199_snapshot_{uuid4().hex[:12]}"
    with engine.connect() as connection:
        outer = connection.begin()
        try:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
            connection.execute(text(f'SET LOCAL search_path TO "{schema}"'))
            connection.execute(
                text("CREATE TABLE certifications (id integer PRIMARY KEY, name text)")
            )
            connection.execute(
                text(
                    "CREATE TABLE practice_exams (id integer PRIMARY KEY, "
                    "certification_id integer, name text)"
                )
            )
            connection.execute(
                text(
                    "CREATE TABLE exam_attempts (id integer PRIMARY KEY, "
                    "certification_id integer, practice_exam_id integer, status text)"
                )
            )
            connection.execute(
                text("CREATE TABLE exam_results (attempt_id integer, score integer)")
            )
            connection.execute(
                text("INSERT INTO certifications VALUES (1, 'Legacy certification')")
            )
            connection.execute(
                text("INSERT INTO practice_exams VALUES (1, 1, 'Legacy exam')")
            )
            connection.execute(
                text(
                    "INSERT INTO exam_attempts VALUES (1, 1, 1, 'submitted'), "
                    "(2, 1, NULL, 'submitted'), (3, 1, 1, 'in_progress')"
                )
            )
            connection.execute(text("INSERT INTO exam_results VALUES (1, 85), (2, 50)"))
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()
            connection.execute(text("UPDATE certifications SET name = 'Renamed'"))
            connection.execute(text("UPDATE practice_exams SET name = 'Renamed'"))
            rows = connection.execute(
                text(
                    "SELECT id, practice_exam_id, status, exam_name_snapshot, "
                    "certification_name_snapshot FROM exam_attempts ORDER BY id"
                )
            ).all()
            assert [tuple(row) for row in rows] == [
                (1, 1, "submitted", "Legacy exam", "Legacy certification"),
                (2, None, "submitted", None, "Legacy certification"),
                (3, 1, "in_progress", "Legacy exam", "Legacy certification"),
            ]
            assert connection.execute(
                text("SELECT attempt_id, score FROM exam_results ORDER BY attempt_id")
            ).all() == [(1, 85), (2, 50)]
            with pytest.raises(RuntimeError, match="Unsafe attempt name snapshot"):
                migration.downgrade()
        finally:
            outer.rollback()
