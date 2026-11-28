"""Verify the shared essay/rubric migration history and upgrade compatibility."""

import os
from pathlib import Path
from uuid import uuid4

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy.exc import IntegrityError

from app.db.session import engine
from scripts.seed_essay_e2e import validate_seed_target

SCRIPTS = Path(__file__).resolve().parents[1] / "alembic"
ESSAY = "e120a6b4c9d2"
RUBRIC = "f7a2b9c4d6e8"
MERGE = "a120121b4c5d"
BASE = "d122203a4b5c"
RECOVERY = "e089a1b2c3d4"
INTEGRATION = "a089120121de"
DEPLOYMENT = "a089121d0e01"
FINAL = "a12089d0e111"


@pytest.fixture
def scripts():
    return ScriptDirectory(str(SCRIPTS))


def test_essay_rubric_migration_graph(scripts):
    assert scripts.get_revision(ESSAY).down_revision == BASE
    assert scripts.get_revision(RUBRIC).down_revision == BASE
    merge = scripts.get_revision(MERGE)
    assert set(merge.down_revision) == {ESSAY, RUBRIC}
    assert scripts.get_revision(RECOVERY).down_revision == BASE
    assert set(scripts.get_revision(INTEGRATION).down_revision) == {MERGE, RECOVERY}
    assert set(scripts.get_revision(DEPLOYMENT).down_revision) == {RECOVERY, RUBRIC}
    assert set(scripts.get_revision(FINAL).down_revision) == {INTEGRATION, DEPLOYMENT}
    heads = scripts.get_heads()
    assert len(heads) == 1
    assert {MERGE, FINAL} <= {
        revision.revision for revision in scripts.iterate_revisions(heads[0], "base")
    }


def test_unsafe_merge_downgrade_is_blocked(scripts):
    with pytest.raises(RuntimeError, match="Unsafe essay/rubric merge downgrade"):
        scripts.get_revision(MERGE).module.downgrade()
    with pytest.raises(RuntimeError, match="Unsafe recovery/essay merge downgrade"):
        scripts.get_revision(INTEGRATION).module.downgrade()


@pytest.mark.parametrize("first, second", [(ESSAY, RUBRIC), (RUBRIC, ESSAY)])
def test_both_parent_upgrade_orders_preserve_essay_and_rubric_data(
    scripts, first, second
):
    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("PostgreSQL integration tests are opt-in")
    validate_seed_target(engine.url)
    schema = f"jhep120121_merge_{uuid4().hex[:12]}"
    existing_id, essay_id, criterion_id = uuid4(), uuid4(), uuid4()
    with engine.connect() as connection:
        outer = connection.begin()
        try:
            connection.execute(sa.text(f'CREATE SCHEMA "{schema}"'))
            connection.execute(sa.text(f'SET LOCAL search_path TO "{schema}"'))
            connection.execute(
                sa.text(
                    "CREATE TABLE question_versions ("
                    "id uuid primary key, question_type varchar(32) not null, "
                    "CONSTRAINT ck_question_versions_type CHECK "
                    "(question_type IN ('multiple_choice', 'short_answer')))"
                )
            )
            connection.execute(
                sa.text(
                    "CREATE TABLE text_answer_keys ("
                    "question_version_id uuid primary key "
                    "REFERENCES question_versions(id), "
                    "expected_answer text not null, max_points integer not null)"
                )
            )
            connection.execute(
                sa.text("INSERT INTO question_versions VALUES (:id, 'short_answer')"),
                {"id": existing_id},
            )
            with Operations.context(MigrationContext.configure(connection)):
                scripts.get_revision(first).module.upgrade()
                connection.execute(
                    sa.text("INSERT INTO question_versions VALUES (:id, 'essay')"),
                    {"id": essay_id},
                )
                connection.execute(
                    sa.text(
                        "INSERT INTO text_answer_keys "
                        "(question_version_id, expected_answer, max_points) "
                        "VALUES (:id, 'Model answer', 2)"
                    ),
                    {"id": essay_id},
                )
                if first == RUBRIC:
                    connection.execute(
                        sa.text(
                            "UPDATE text_answer_keys "
                            "SET criteria_markdown = '**Accuracy**' "
                            "WHERE question_version_id = :id"
                        ),
                        {"id": essay_id},
                    )
                    connection.execute(
                        sa.text(
                            "INSERT INTO rubric_criteria "
                            "(id, question_version_id, position, name, points) "
                            "VALUES (:criterion, :essay, 1, 'Accuracy', 2)"
                        ),
                        {"criterion": criterion_id, "essay": essay_id},
                    )
                scripts.get_revision(second).module.upgrade()
                scripts.get_revision(MERGE).module.upgrade()
            assert dict(
                connection.execute(
                    sa.text("SELECT id, question_type FROM question_versions")
                ).all()
            ) == {existing_id: "short_answer", essay_id: "essay"}
            answer = connection.execute(
                sa.text(
                    "SELECT expected_answer, max_points, criteria_markdown "
                    "FROM text_answer_keys WHERE question_version_id = :id"
                ),
                {"id": essay_id},
            ).one()
            assert tuple(answer) == (
                "Model answer",
                2,
                "**Accuracy**" if first == RUBRIC else None,
            )
            criteria = connection.execute(
                sa.text("SELECT name, points FROM rubric_criteria")
            ).all()
            assert criteria == ([("Accuracy", 2)] if first == RUBRIC else [])
            with pytest.raises(IntegrityError), connection.begin_nested():
                connection.execute(
                    sa.text("INSERT INTO question_versions VALUES (:id, 'unknown')"),
                    {"id": uuid4()},
                )
        finally:
            outer.rollback()


@pytest.mark.parametrize("recovery_first", [False, True])
def test_recovery_merge_preserves_existing_attempts(scripts, recovery_first):
    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("PostgreSQL integration tests are opt-in")
    validate_seed_target(engine.url)
    schema = f"jhep12089_merge_{uuid4().hex[:12]}"
    with engine.connect() as connection:
        outer = connection.begin()
        try:
            connection.execute(sa.text(f'CREATE SCHEMA "{schema}"'))
            connection.execute(sa.text(f'SET LOCAL search_path TO "{schema}"'))
            connection.execute(
                sa.text(
                    "CREATE TABLE question_versions ("
                    "id uuid primary key, question_type varchar(32) not null, "
                    "CONSTRAINT ck_question_versions_type CHECK "
                    "(question_type IN ('multiple_choice', 'short_answer')))"
                )
            )
            connection.execute(
                sa.text(
                    "CREATE TABLE text_answer_keys ("
                    "question_version_id uuid primary key "
                    "REFERENCES question_versions(id), "
                    "expected_answer text not null, max_points integer not null)"
                )
            )
            connection.execute(
                sa.text("CREATE TABLE exam_attempts (id integer primary key)")
            )
            connection.execute(sa.text("INSERT INTO exam_attempts VALUES (1)"))
            with Operations.context(MigrationContext.configure(connection)):
                if recovery_first:
                    scripts.get_revision(RECOVERY).module.upgrade()
                    connection.execute(
                        sa.text("UPDATE exam_attempts SET recovery_revision = 7")
                    )
                for revision in (ESSAY, RUBRIC, MERGE):
                    scripts.get_revision(revision).module.upgrade()
                if not recovery_first:
                    scripts.get_revision(RECOVERY).module.upgrade()
                scripts.get_revision(INTEGRATION).module.upgrade()
            row = connection.execute(
                sa.text("SELECT id, recovery_revision FROM exam_attempts")
            ).one()
            assert tuple(row) == (1, 7 if recovery_first else 0)
            assert (
                connection.scalar(sa.text("SELECT count(*) FROM rubric_criteria")) == 0
            )
            with pytest.raises(IntegrityError), connection.begin_nested():
                connection.execute(
                    sa.text("UPDATE exam_attempts SET recovery_revision = -1")
                )
        finally:
            outer.rollback()
