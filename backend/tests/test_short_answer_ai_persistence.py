"""JHEP-221: migration, safe storage, and transaction-level duplicate protection."""

import os
from dataclasses import replace
from importlib.util import module_from_spec, spec_from_file_location
from io import StringIO
from types import SimpleNamespace
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import IntegrityError
from sqlalchemy.schema import CreateTable
from sqlmodel import Session
from test_deployment_migration_graph import migration_graph as migration_graph

from app.db.session import engine
from app.models.ai_evaluation import ShortAnswerAiEvaluation
from app.services.ai_grading.persistence import (
    claim_evaluation,
    complete_evaluation,
    mark_unavailable,
    reserve_evaluation,
)
from app.services.ai_grading.schemas import (
    EvaluationUnavailableError,
    ProvisionalEvaluation,
    prepare_input,
)

REVISION = "c194221a0e01"
PARENT = "d111b2c3e4f5"
TABLE = "short_answer_ai_evaluations"


def _migration(graph):
    _, paths = graph
    spec = spec_from_file_location("short_answer_ai_migration", paths[REVISION])
    assert spec is not None and spec.loader is not None
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_migration_extends_audit_head(migration_graph):
    graph, _ = migration_graph
    assert len(graph.heads) == 1
    assert graph.get_revision(REVISION).down_revision == PARENT
    assert REVISION in {r.revision for r in graph.iterate_revisions("heads", "base")}


def test_migration_and_model_have_same_constraints(migration_graph):
    migration = _migration(migration_graph)
    output = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": output}
    )
    with Operations.context(context):
        migration.upgrade()
        with pytest.raises(RuntimeError, match="Unsafe AI evaluation downgrade"):
            migration.downgrade()
    sql = output.getvalue()
    table = ShortAnswerAiEvaluation.__table__
    model_sql = str(CreateTable(table).compile(dialect=postgresql.dialect()))
    for constraint in table.constraints:
        if constraint.name:
            assert constraint.name in sql
            assert constraint.name in model_sql
    for column in table.columns:
        assert column.name in sql
    assert "PRIMARY KEY (attempt_id, question_version_id)" in sql
    assert "ON DELETE CASCADE" in sql
    assert "CREATE INDEX ix_short_ai_status_created" in sql
    assert "CREATE TABLE exam_results" not in sql
    assert "ALTER TABLE" not in sql


@pytest.fixture
def records():
    attempt, question, version = uuid4(), uuid4(), uuid4()
    return {
        "response": SimpleNamespace(
            attempt_id=attempt,
            question_id=question,
            question_version_id=version,
            is_submitted=True,
            selected_option_ids=None,
            text_response="It protects information in transit.",
        ),
        "pinned": SimpleNamespace(
            attempt_id=attempt, question_id=question, question_version_id=version
        ),
        "version": SimpleNamespace(
            id=version,
            question_id=question,
            question_type="short_answer",
            ai_assistance_enabled=True,
            review_status="approved",
            question_text="What does HTTPS protect?",
        ),
        "answer_key": SimpleNamespace(
            question_version_id=version,
            expected_answer="Confidentiality and integrity.",
            max_points=5,
        ),
        "criteria": [
            SimpleNamespace(
                question_version_id=version, position=2, name="Integrity", points=2
            ),
            SimpleNamespace(
                question_version_id=version,
                position=1,
                name="Confidentiality",
                points=3,
            ),
        ],
    }


class CaptureSession:
    """Inspect the actual PostgreSQL statements without executing SQL."""

    def __init__(self, value=None):
        self.value = value
        self.statements = []

    def execute(self, statement):
        self.statements.append(statement)
        return SimpleNamespace(scalar_one_or_none=lambda: self.value)


def _result():
    return ProvisionalEvaluation(
        (2, 0), "Identifies protection.", "Explain integrity.", "gpt-6-luna", 450, 80
    )


def _ids(records):
    return records["response"].attempt_id, records["version"].id


def test_reservation_has_no_raw_content_and_uses_conflict_guard(records):
    session = CaptureSession(uuid4())
    assert reserve_evaluation(session, **records)
    statement = session.statements[0].compile(dialect=postgresql.dialect())
    assert "ON CONFLICT (attempt_id, question_version_id) DO NOTHING" in str(statement)
    params = statement.params
    assert params["rubric_snapshot"] == [
        {"position": 1, "max_points": 3},
        {"position": 2, "max_points": 2},
    ]
    assert len(params["input_digest"]) == 64
    for raw in (
        records["response"].text_response,
        records["version"].question_text,
        records["answer_key"].expected_answer,
    ):
        assert raw not in repr(params)


@pytest.mark.parametrize(
    "kind", ["essay", "multiple_choice", "draft", "wrong_version", "ai_disabled"]
)
def test_ineligible_rows_never_reach_database(records, kind):
    if kind == "draft":
        records["response"].is_submitted = False
    elif kind == "ai_disabled":
        records["version"].ai_assistance_enabled = False
    elif kind == "wrong_version":
        records["pinned"].question_version_id = uuid4()
    else:
        records["version"].question_type = kind
    session = CaptureSession()
    with pytest.raises(EvaluationUnavailableError):
        reserve_evaluation(session, **records)
    assert not session.statements


@pytest.mark.parametrize(
    "result",
    [
        replace(_result(), points=(4, 0)),
        replace(_result(), points=(True, 0)),
        replace(_result(), strengths="<script>bad</script>"),
        replace(_result(), model="wrong-model"),
        replace(_result(), input_tokens=0),
        replace(_result(), output_tokens=351),
    ],
)
def test_invalid_completion_never_writes(records, result):
    session = CaptureSession()
    attempt, version = _ids(records)
    with pytest.raises(EvaluationUnavailableError):
        complete_evaluation(
            session,
            attempt_id=attempt,
            version_id=version,
            token=uuid4(),
            prepared=prepare_input(**records),
            result=result,
        )
    assert not session.statements


def test_completion_statement_is_guarded_and_calculates_score(records):
    session = CaptureSession(uuid4())
    attempt, version = _ids(records)
    token = uuid4()
    assert complete_evaluation(
        session,
        attempt_id=attempt,
        version_id=version,
        token=token,
        prepared=prepare_input(**records),
        result=_result(),
    )
    statement = session.statements[0].compile(dialect=postgresql.dialect())
    assert "WHERE" in str(statement)
    assert f"{TABLE}.claim_token =" in str(statement)
    assert f"{TABLE}.input_digest =" in str(statement)
    assert statement.params["provisional_score"] == 2
    assert statement.params["criterion_points"] == [2, 0]
    assert statement.params["claim_token"] is None
    assert "exam_results" not in str(statement)


@pytest.fixture
def postgres_session(migration_graph):
    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("PostgreSQL integration tests are opt-in")
    if engine.url.get_backend_name() != "postgresql":
        pytest.fail("PostgreSQL required")
    if engine.url.host not in ("localhost", "127.0.0.1", None):
        pytest.fail("Refusing to run against a remote database")
    if not engine.url.database or "prod" in engine.url.database.lower():
        pytest.fail("Refusing to run against a production-looking database")
    schema = f"jhep221_{uuid4().hex[:12]}"
    with engine.connect() as connection:
        outer = connection.begin()
        try:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
            connection.execute(text(f'SET LOCAL search_path TO "{schema}"'))
            # Minimal parent schema matches the real composite uniqueness.
            connection.execute(
                text(
                    "CREATE TABLE exam_responses (attempt_id uuid NOT NULL, "
                    "question_version_id uuid NOT NULL, text_response text NOT NULL, "
                    "UNIQUE (attempt_id, question_version_id))"
                )
            )
            connection.execute(
                text("CREATE TABLE exam_results (score integer NOT NULL)")
            )
            connection.execute(text("INSERT INTO exam_results VALUES (85)"))
            with Operations.context(MigrationContext.configure(connection)):
                _migration(migration_graph).upgrade()
            with Session(
                bind=connection, join_transaction_mode="create_savepoint"
            ) as session:
                yield session
        finally:
            outer.rollback()


def _seed(session, records):
    attempt, version = _ids(records)
    session.execute(
        text("INSERT INTO exam_responses VALUES (:attempt, :version, :answer)"),
        {
            "attempt": attempt,
            "version": version,
            "answer": records["response"].text_response,
        },
    )
    assert reserve_evaluation(session, **records)
    return attempt, version


def _row(session, attempt, version):
    return (
        session.execute(
            text(
                f"SELECT * FROM {TABLE} WHERE attempt_id = :attempt "
                "AND question_version_id = :version"
            ),
            {"attempt": attempt, "version": version},
        )
        .mappings()
        .one()
    )


def test_postgres_duplicate_claim_completion_and_final_grade_isolation(
    postgres_session, records
):
    session = postgres_session
    attempt, version = _seed(session, records)
    assert not reserve_evaluation(session, **records)
    token = claim_evaluation(session, attempt, version)
    assert token is not None
    assert claim_evaluation(session, attempt, version) is None
    kwargs = dict(
        attempt_id=attempt,
        version_id=version,
        prepared=prepare_input(**records),
        result=_result(),
    )
    assert not complete_evaluation(session, token=uuid4(), **kwargs)
    assert complete_evaluation(session, token=token, **kwargs)
    assert not complete_evaluation(session, token=token, **kwargs)
    assert not mark_unavailable(session, attempt, version, token)
    assert not reserve_evaluation(session, **records)
    row = _row(session, attempt, version)
    assert row["status"] == "ready"
    assert row["provisional_score"] == 2
    assert row["criterion_points"] == [2, 0]
    assert row["provider"] == "openai"
    assert row["prompt_version"] == "jhep-220-v2"
    assert row["completed_at"] is not None
    assert session.execute(text("SELECT score FROM exam_results")).scalar_one() == 85
    assert (
        session.execute(text("SELECT text_response FROM exam_responses")).scalar_one()
        == records["response"].text_response
    )


def test_postgres_changed_rubric_and_unavailable_are_safe(postgres_session, records):
    session = postgres_session
    attempt, version = _seed(session, records)
    token = claim_evaluation(session, attempt, version)
    assert token is not None
    records["criteria"][0].name = "Changed criterion"
    assert not complete_evaluation(
        session,
        attempt_id=attempt,
        version_id=version,
        token=token,
        prepared=prepare_input(**records),
        result=_result(),
    )
    assert mark_unavailable(session, attempt, version, token)
    row = _row(session, attempt, version)
    assert row["status"] == "unavailable"
    assert row["provisional_score"] is None
    assert row["criterion_points"] is None
    assert row["strengths"] is None
    assert row["rubric_snapshot"] == [
        {"position": 1, "max_points": 3},
        {"position": 2, "max_points": 2},
    ]
    assert claim_evaluation(session, attempt, version) is None


def test_postgres_constraints_and_cascade(postgres_session, records):
    session = postgres_session
    attempt, version = _seed(session, records)
    with pytest.raises(IntegrityError), session.begin_nested():
        session.execute(text(f"UPDATE {TABLE} SET provisional_score = 99"))
    with pytest.raises(IntegrityError), session.begin_nested():
        session.execute(text(f"UPDATE {TABLE} SET status = 'ready'"))
    with pytest.raises(IntegrityError), session.begin_nested():
        session.execute(
            text(f"UPDATE {TABLE} SET attempt_id = :other"), {"other": uuid4()}
        )
    session.execute(
        text("DELETE FROM exam_responses WHERE attempt_id = :attempt"),
        {"attempt": attempt},
    )
    assert session.execute(text(f"SELECT count(*) FROM {TABLE}")).scalar_one() == 0
    assert session.execute(text("SELECT score FROM exam_results")).scalar_one() == 85
