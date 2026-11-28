"""Real PostgreSQL + service + HTTP integration, opt-in on LOCAL databases only.

Ordinary tests roll back their own schema. The concurrency test uses a unique
committed schema so independent connections can race, then drops only that schema.
"""

import importlib.util
import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from threading import Barrier
from types import SimpleNamespace
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import inspect, text
from sqlmodel import Session, SQLModel, select

from app import models  # noqa: F401
from app.api.deps import get_authenticated_subject
from app.api.v1.endpoints.journal import router
from app.db.session import engine, get_session
from app.models import (
    AnswerOption,
    Certification,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    ExamResult,
    Question,
    QuestionVersion,
    User,
)
from app.models.saved_question import SavedQuestion
from app.services.exam_attempt_service import ExamAttemptService
from app.services.exam_service import ExamService
from app.services.journal_service import JournalService


def _require_local_postgres():
    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("PostgreSQL integration tests are opt-in")
    if engine.url.get_backend_name() != "postgresql":
        pytest.fail("Journal integration tests require PostgreSQL")
    if engine.url.host not in ("localhost", "127.0.0.1", None):
        pytest.fail("Refusing journal integration tests on a remote host")


@pytest.fixture
def journal_session():
    _require_local_postgres()
    schema = f"jhep200_{uuid4().hex}"
    with engine.connect() as connection:
        outer = connection.begin()
        try:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
            scoped = connection.execution_options(schema_translate_map={None: schema})
            SQLModel.metadata.create_all(scoped)
            with Session(
                bind=scoped, join_transaction_mode="create_savepoint"
            ) as session:
                session.info["journal_schema"] = schema
                yield session
        finally:
            outer.rollback()


class _Selector:
    def __init__(self, pins):
        self.pins = pins

    def select_random_eligible(self, certification_id, question_count):
        return [
            SimpleNamespace(question_id=question, question_version_id=version)
            for question, version in self.pins[:question_count]
        ]


class _Bank:
    def __init__(self, session, mode="deferred"):
        self.session = session
        self.learner = User(email=f"journal-{uuid4().hex}@example.com")
        self.cert = Certification(
            name="Journal test certification",
            code=uuid4().hex[:12],
            passing_threshold_pct=50,
            feedback_mode=mode,
        )
        session.add_all([self.learner, self.cert])
        session.flush()

    def question(self, question_type="multiple_choice"):
        question = Question(
            certification_id=self.cert.id,
            difficulty="easy",
            created_by_id=self.learner.id,
        )
        self.session.add(question)
        self.session.flush()
        version = QuestionVersion(
            question_id=question.id,
            version_number=1,
            question_text="Original question: $x^2$ — 日本語 / مرحبا",
            question_type=question_type,
            allows_multiple_answers=False,
            explanation="Original released explanation",
            review_status="approved",
            publication_status="active",
            submitted_by_id=self.learner.id,
            reviewed_by_id=self.learner.id,
            reviewed_at=datetime.now(UTC),
        )
        self.session.add(version)
        self.session.flush()
        options = []
        if question_type == "multiple_choice":
            for position in (1, 2):
                option = AnswerOption(
                    question_version_id=version.id,
                    position=position,
                    option_text=f"Original option {position}",
                    is_correct=position == 1,
                )
                self.session.add(option)
                options.append(option.id)
        self.session.flush()
        return question, version, options

    def attempt(self, question, version, options, *, complete=True, correct=True):
        created = ExamService(
            self.session, selector=_Selector([(question.id, version.id)])
        ).create_exam(
            learner_id=self.learner.id, certification_id=self.cert.id, question_count=1
        )
        attempt = self.session.get(ExamAttempt, created.attempt_id)
        service = ExamAttemptService(self.session)
        if complete:
            if version.question_type == "multiple_choice":
                service.submit_question(
                    attempt,
                    version.id,
                    selected_option_ids=[options[0 if correct else 1]],
                    text_response=None,
                )
            else:
                service.submit_question(
                    attempt,
                    version.id,
                    selected_option_ids=None,
                    text_response="My historical written answer 日本語",
                )
            service.final_submit(attempt)
        return attempt

    def args(self, attempt, version):
        return {
            "attempt_id": attempt.id,
            "question_version_id": version.id,
            "learner_id": self.learner.id,
        }


@contextmanager
def _client(session, learner_id):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/journal")
    app.dependency_overrides[get_session] = lambda: session
    app.dependency_overrides[get_authenticated_subject] = lambda: str(learner_id)
    with TestClient(app) as client:
        yield client


def _target(attempt, version):
    return f"/api/v1/journal/attempts/{attempt.id}/questions/{version.id}"


def _snapshot(session):
    session.expire_all()
    snapshot = {}
    for model in (
        ExamAttempt,
        ExamAttemptQuestion,
        ExamResponse,
        ExamQuestionGrade,
        ExamResult,
    ):
        snapshot[model.__name__] = sorted(
            [row.model_dump(mode="json") for row in session.exec(select(model)).all()],
            key=lambda row: row["id"],
        )
    return snapshot


def test_save_reload_unsave_are_idempotent_and_never_change_attempts(journal_session):
    session = journal_session
    bank = _Bank(session)
    q, v, options = bank.question()
    attempt = bank.attempt(q, v, options)
    before = _snapshot(session)
    with _client(session, bank.learner.id) as client:
        target = _target(attempt, v)
        assert client.get(target).json()["saved"] is False
        first = client.put(target)
        second = client.put(target)
        assert first.status_code == second.status_code == 200
        assert first.json() == second.json()
        assert first.json()["saved"] is True
        entry_id = first.json()["entry_id"]
        page = client.get("/api/v1/journal").json()
        assert page["total"] == 1
        assert len(page["items"]) == 1
        assert page["items"][0]["id"] == entry_id
        assert client.get(f"/api/v1/journal/{entry_id}/review").status_code == 200
        # Fresh identity map/session, not browser storage or an in-memory service cache.
        with Session(
            bind=session.connection(), join_transaction_mode="create_savepoint"
        ) as other:
            reloaded = JournalService(other).state(**bank.args(attempt, v))
            assert str(reloaded.entry_id) == entry_id
            assert (
                reloaded.saved_at.isoformat().replace("+00:00", "Z")
                == first.json()["saved_at"]
            )
        assert client.delete(target).status_code == 204
        assert client.delete(target).status_code == 204
        assert client.get(target).json()["saved"] is False
        assert client.get("/api/v1/journal").json()["total"] == 0
        assert client.get(f"/api/v1/journal/{entry_id}/review").status_code == 404
    assert _snapshot(session) == before


def test_foreign_learner_cannot_list_save_unsave_open_or_remove(journal_session):
    session = journal_session
    bank = _Bank(session)
    q, v, options = bank.question()
    attempt = bank.attempt(q, v, options)
    saved = JournalService(session).save(**bank.args(attempt, v))
    stranger = User(email=f"stranger-{uuid4().hex}@example.com")
    session.add(stranger)
    session.commit()
    before = _snapshot(session)
    with _client(session, stranger.id) as client:
        page = client.get(
            "/api/v1/journal", params={"learner_id": str(bank.learner.id)}
        )
        assert page.json()["items"] == []
        assert page.json()["total"] == 0
        for method in ("GET", "PUT", "DELETE"):
            foreign = client.request(method, _target(attempt, v))
            unknown = client.request(
                method, f"/api/v1/journal/attempts/{uuid4()}/questions/{v.id}"
            )
            assert foreign.status_code == unknown.status_code == 404
            assert foreign.json() == unknown.json()
        for suffix, method in (("/review", "GET"), ("", "DELETE")):
            foreign = client.request(
                method, f"/api/v1/journal/{saved.entry_id}{suffix}"
            )
            unknown = client.request(method, f"/api/v1/journal/{uuid4()}{suffix}")
            assert foreign.status_code == unknown.status_code == 404
            assert foreign.json() == unknown.json()
            assert "Original" not in foreign.text
    assert JournalService(session).state(**bank.args(attempt, v)).saved is True
    assert _snapshot(session) == before


@pytest.mark.parametrize("mode", ["immediate", "deferred"])
def test_active_flags_never_create_journal_entries_or_release_keys(
    journal_session, mode
):
    session = journal_session
    bank = _Bank(session, mode)
    q, v, options = bank.question()
    attempt = bank.attempt(q, v, options, complete=False)
    pin = session.exec(
        select(ExamAttemptQuestion).where(ExamAttemptQuestion.attempt_id == attempt.id)
    ).one()
    pin.flagged_for_review = True
    session.add(pin)
    session.commit()
    with _client(session, bank.learner.id) as client:
        for method in ("GET", "PUT", "DELETE"):
            response = client.request(method, _target(attempt, v))
            assert response.status_code == 409
            assert "correct_option_ids" not in response.text
            assert "Original released explanation" not in response.text
        assert client.get("/api/v1/journal").json()["total"] == 0
    ExamAttemptService(session).final_submit(attempt)
    journal = JournalService(session)
    assert journal.list_entries(learner_id=bank.learner.id).total == 0
    journal.save(**bank.args(attempt, v))
    journal.remove(**bank.args(attempt, v))
    session.refresh(pin)
    assert pin.flagged_for_review is True


def test_wrong_question_and_wrong_version_cannot_be_saved(journal_session):
    session = journal_session
    bank = _Bank(session)
    q, v, options = bank.question()
    _, other_version, _ = bank.question()
    attempt = bank.attempt(q, v, options)
    with _client(session, bank.learner.id) as client:
        for identifier in (q.id, other_version.id, uuid4()):
            target = f"/api/v1/journal/attempts/{attempt.id}/questions/{identifier}"
            for method in ("GET", "PUT", "DELETE"):
                assert client.request(method, target).status_code == 404
    assert JournalService(session).list_entries(learner_id=bank.learner.id).total == 0


def test_retakes_remain_separate_and_removing_one_preserves_the_other(journal_session):
    session = journal_session
    bank = _Bank(session)
    q, v, options = bank.question()
    first = bank.attempt(q, v, options, correct=True)
    second = bank.attempt(q, v, options, correct=False)
    journal = JournalService(session)
    first_saved = journal.save(**bank.args(first, v))
    second_saved = journal.save(**bank.args(second, v))
    before = _snapshot(session)
    assert first_saved.entry_id != second_saved.entry_id
    first_detail = journal.read(
        entry_id=first_saved.entry_id, learner_id=bank.learner.id
    )
    second_detail = journal.read(
        entry_id=second_saved.entry_id, learner_id=bank.learner.id
    )
    assert first_detail.question_status == "correct"
    assert second_detail.question_status == "incorrect"
    assert first_detail.submitted_response.selected_option_ids == [options[0]]
    assert second_detail.submitted_response.selected_option_ids == [options[1]]
    journal.remove_entry(entry_id=first_saved.entry_id, learner_id=bank.learner.id)
    page = journal.list_entries(learner_id=bank.learner.id)
    assert page.total == 1
    assert page.items[0].id == second_saved.entry_id
    assert _snapshot(session) == before


def test_retired_and_replaced_versions_reopen_original_history(journal_session):
    session = journal_session
    bank = _Bank(session)
    q, old, options = bank.question()
    attempt = bank.attempt(q, old, options, correct=False)
    journal = JournalService(session)
    saved = journal.save(**bank.args(attempt, old))
    before = journal.read(entry_id=saved.entry_id, learner_id=bank.learner.id)
    old.publication_status = "retired"
    session.add(old)
    session.flush()
    replacement = QuestionVersion(
        question_id=q.id,
        version_number=2,
        question_text="REPLACEMENT QUESTION",
        question_type="multiple_choice",
        allows_multiple_answers=False,
        explanation="REPLACEMENT EXPLANATION",
        review_status="approved",
        publication_status="active",
        submitted_by_id=bank.learner.id,
        reviewed_by_id=bank.learner.id,
        reviewed_at=datetime.now(UTC),
    )
    session.add(replacement)
    session.commit()
    after = journal.read(entry_id=saved.entry_id, learner_id=bank.learner.id)
    assert before.model_dump() == after.model_dump()
    assert after.question_version_id == old.id
    assert after.submitted_response.selected_option_ids == [options[1]]
    assert "REPLACEMENT" not in after.model_dump_json()
    assert (
        "REPLACEMENT"
        not in journal.list_entries(learner_id=bank.learner.id).model_dump_json()
    )


@pytest.mark.parametrize("question_type", ["short_answer", "essay"])
def test_pending_manual_grading_refreshes_without_resaving(
    journal_session, question_type
):
    session = journal_session
    bank = _Bank(session)
    q, v, options = bank.question(question_type)
    attempt = bank.attempt(q, v, options)
    journal = JournalService(session)
    saved = journal.save(**bank.args(attempt, v))
    pending = journal.list_entries(learner_id=bank.learner.id)
    assert pending.items[0].status == "pending_manual_grading"
    grade = session.exec(
        select(ExamQuestionGrade).where(
            ExamQuestionGrade.attempt_id == attempt.id,
            ExamQuestionGrade.question_version_id == v.id,
        )
    ).one()
    # Fixture-only grading update; this is not a new manual-grading implementation.
    grade.outcome = "manually_graded"
    grade.points_earned = 1
    grade.max_points = 2
    grade.graded_by_id = bank.learner.id
    grade.feedback = "Original learner-facing feedback"
    session.add(grade)
    session.commit()
    page = journal.list_entries(learner_id=bank.learner.id)
    assert page.items[0].status == "manually_graded"
    assert page.items[0].saved_at == saved.saved_at
    detail = journal.read(entry_id=saved.entry_id, learner_id=bank.learner.id)
    assert (
        detail.submitted_response.text_response == "My historical written answer 日本語"
    )
    assert detail.grading.feedback == "Original learner-facing feedback"
    assert "graded_by_id" not in detail.model_dump_json()


def test_list_pagination_has_stable_ties_and_never_serializes_answers(journal_session):
    session = journal_session
    bank = _Bank(session)
    journal = JournalService(session)
    same_time = datetime(2026, 1, 1, tzinfo=UTC)
    identifiers = []
    for _ in range(3):
        q, v, options = bank.question()
        attempt = bank.attempt(q, v, options)
        saved = journal.save(**bank.args(attempt, v))
        identifiers.append(saved.entry_id)
        entry = session.get(SavedQuestion, saved.entry_id)
        entry.saved_at = same_time
        session.add(entry)
    session.commit()
    first = journal.list_entries(learner_id=bank.learner.id, limit=2, offset=0)
    second = journal.list_entries(learner_id=bank.learner.id, limit=2, offset=2)
    assert first.total == second.total == 3
    actual = [item.id for item in first.items + second.items]
    assert actual == sorted(identifiers, reverse=True)
    assert len(set(actual)) == 3
    empty = journal.list_entries(learner_id=bank.learner.id, offset=100)
    assert empty.total == 3 and empty.items == []
    payload = first.model_dump_json()
    for forbidden in (
        "correct_option_ids",
        "submitted_response",
        "explanation",
        "graded_by_id",
    ):
        assert forbidden not in payload


def test_newer_saved_dates_sort_before_older_dates(journal_session):
    session = journal_session
    bank = _Bank(session)
    journal = JournalService(session)
    saved_entries = []
    for month in (2, 1):
        q, v, options = bank.question()
        attempt = bank.attempt(q, v, options)
        saved = journal.save(**bank.args(attempt, v))
        entry = session.get(SavedQuestion, saved.entry_id)
        entry.saved_at = datetime(2026, month, 1, tzinfo=UTC)
        session.add(entry)
        session.commit()
        saved_entries.append(entry.id)
    assert [
        item.id for item in journal.list_entries(learner_id=bank.learner.id).items
    ] == saved_entries


def test_migration_upgrade_and_downgrade_preserve_existing_history(journal_session):
    session = journal_session
    bank = _Bank(session)
    q, v, options = bank.question()
    bank.attempt(q, v, options)
    before = _snapshot(session)
    connection = session.connection()
    SavedQuestion.__table__.drop(connection)
    path = (
        Path(__file__).resolve().parents[1]
        / "alembic/versions/f200a1b2c3d4_add_saved_questions.py"
    )
    spec = importlib.util.spec_from_file_location("journal_migration_under_test", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    with Operations.context(MigrationContext.configure(connection)):
        module.upgrade()
        inspector = inspect(connection)
        constraints = inspector.get_unique_constraints(
            "saved_questions", schema=session.info["journal_schema"]
        )
        assert any(c["column_names"] == ["attempt_question_id"] for c in constraints)
        module.downgrade()
        assert not inspect(connection).has_table(
            "saved_questions", schema=session.info["journal_schema"]
        )
        module.upgrade()
    assert _snapshot(session) == before


def test_two_concurrent_saves_create_one_durable_entry():
    _require_local_postgres()
    schema = f"jhep200_race_{uuid4().hex}"
    schema_map = {None: schema}
    with engine.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    try:
        with engine.begin() as connection:
            scoped = connection.execution_options(schema_translate_map=schema_map)
            SQLModel.metadata.create_all(scoped)
        with engine.connect() as connection:
            scoped = connection.execution_options(schema_translate_map=schema_map)
            with Session(bind=scoped) as session:
                bank = _Bank(session)
                q, v, options = bank.question()
                attempt = bank.attempt(q, v, options)
                args = bank.args(attempt, v)
                session.commit()
        barrier = Barrier(2, timeout=15)

        def save_independently():
            with engine.connect() as connection:
                scoped = connection.execution_options(schema_translate_map=schema_map)
                with Session(bind=scoped) as session:
                    barrier.wait()
                    return JournalService(session).save(**args)

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [executor.submit(save_independently) for _ in range(2)]
            states = [future.result(timeout=30) for future in futures]
        assert states[0].entry_id == states[1].entry_id
        assert states[0].saved_at == states[1].saved_at
        # A third independent connection sees exactly one committed entry.
        with engine.connect() as connection:
            scoped = connection.execution_options(schema_translate_map=schema_map)
            with Session(bind=scoped) as session:
                assert (
                    JournalService(session)
                    .list_entries(learner_id=args["learner_id"])
                    .total
                    == 1
                )
    finally:
        with engine.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
