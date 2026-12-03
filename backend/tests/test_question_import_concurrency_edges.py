"""JHEP-235: import lock ordering, rollback and bulk publication on PostgreSQL."""

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic
from unittest.mock import Mock

import pytest
from sqlalchemy import event, text
from sqlmodel import Session, select
from test_question_import_postgres import (
    create_ready_batch,
    create_user,
    normalized_mc,
    seed_catalog,
)
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.core.roles import UserRole
from app.models.answer_option import AnswerOption
from app.models.question import Question
from app.models.question_import_batch import QuestionImportBatch
from app.models.question_import_row import QuestionImportRow
from app.models.question_version import QuestionVersion
from app.models.user import User
from app.services.admin_question_service import publish_question_draft
from app.services.question_import_commit_service import (
    QuestionImportCommitConflictError,
    _lock_import_fingerprints,
    commit_question_import_batch,
)
from app.services.question_import_publish_service import (
    QuestionImportPublishConflictError,
    publish_imported_questions,
)
from app.services.question_retirement_service import retire_question


class InjectedImportError(RuntimeError):
    """Simulate a failure before the database transaction commits."""


def _compete(db, first_action, second_action, *, observe, fail_first=False):
    """Require actual PostgreSQL contention while the first commit is paused."""
    first_flushed = Event()
    release_first = Event()
    second_connected = Event()
    pids = {}

    def pause(session):
        session.flush()
        first_flushed.set()
        assert release_first.wait(25), "First transaction was not released"
        if fail_first:
            raise InjectedImportError("Injected pre-commit failure")

    def run(label, action):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            if label == "first":
                event.listen(session, "before_commit", pause, once=True)
            else:
                second_connected.set()
            try:
                return action(session)
            except InjectedImportError:
                # The production service must have rolled back before returning.
                assert not session.in_transaction()
                return "rolled-back"
            except (
                QuestionImportCommitConflictError,
                QuestionImportPublishConflictError,
            ):
                session.rollback()
                return "conflict"

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(run, "first", first_action)
        try:
            assert first_flushed.wait(10), "First transaction never reached commit"
            observe()
            second = workers.submit(run, "second", second_action)
            assert second_connected.wait(10), "Second transaction never connected"
            assert pids["first"] != pids["second"]
            deadline = monotonic() + 10
            with db.connect() as observer:
                while True:
                    blocked = observer.execute(
                        text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                        {"first": pids["first"], "second": pids["second"]},
                    ).scalar_one()
                    if blocked:
                        break
                    assert not second.done(), "Competing mutation bypassed the lock"
                    assert monotonic() < deadline, "No observable lock contention"
                    release_first.wait(0.02)
        finally:
            release_first.set()
        return first.result(timeout=30), second.result(timeout=30)


def _make_batch(session, actor, certification, category, question_texts):
    return create_ready_batch(
        session,
        uploader=actor,
        certification=certification,
        category=category,
        rows=[
            normalized_mc(
                certification=certification,
                category=category,
                question_text=value,
            )
            for value in question_texts
        ],
    )


def _actor(session, actor_id):
    actor = session.get(User, actor_id)
    assert actor is not None
    return actor


def test_fingerprint_lock_keys_are_unique_and_sorted_independent_of_row_order():
    fingerprints = ["a" * 64, "b" * 64, "c" * 64]

    def acquired_keys(values):
        session = Mock(spec=Session)
        session.get_bind.return_value.dialect.name = "postgresql"
        _lock_import_fingerprints(session, values)
        calls = session.execute.call_args_list
        assert all("pg_advisory_xact_lock" in str(call.args[0]) for call in calls)
        return [call.args[1]["key"] for call in calls]

    keys = acquired_keys(fingerprints)
    assert len(keys) == 3
    assert keys == sorted(set(keys))
    assert acquired_keys(fingerprints[::-1] + fingerprints) == keys


@pytest.mark.parametrize("fail_first", [False, True], ids=["reverse-order", "rollback"])
def test_reversed_imports_serialize_and_recover(isolated_engine, fail_first):
    db = isolated_engine
    with Session(db) as session:
        first_actor = create_user(session, role=UserRole.CONTRIBUTOR)
        second_actor = create_user(session, role=UserRole.CONTRIBUTOR)
        certification, category = seed_catalog(session)
        first_id = _make_batch(
            session, first_actor, certification, category, ("Alpha", "Beta")
        ).id
        second_id = _make_batch(
            session, second_actor, certification, category, ("Beta", "Alpha")
        ).id
        first_actor_id, second_actor_id = first_actor.id, second_actor.id

    def first_action(session):
        return commit_question_import_batch(
            session, batch_id=first_id, actor=_actor(session, first_actor_id)
        )

    def second_action(session):
        return commit_question_import_batch(
            session, batch_id=second_id, actor=_actor(session, second_actor_id)
        )

    def observe():
        with Session(db) as session:
            assert session.exec(select(Question)).all() == []
            assert session.exec(select(AnswerOption)).all() == []
            batches = session.exec(select(QuestionImportBatch)).all()
            assert all(batch.status == "ready" for batch in batches)

    first, second = _compete(
        db, first_action, second_action, observe=observe, fail_first=fail_first
    )
    if fail_first:
        assert first == "rolled-back"
        winner, loser_id = second, first_id
    else:
        assert second == "conflict"
        winner, loser_id = first, second_id
    assert not winner.already_imported
    assert winner.imported_rows == 2

    with Session(db) as session:
        assert len(session.exec(select(Question)).all()) == 2
        versions = session.exec(select(QuestionVersion)).all()
        assert Counter(v.question_text for v in versions) == Counter(["Alpha", "Beta"])
        assert len(session.exec(select(AnswerOption)).all()) == 4
        loser = session.get(QuestionImportBatch, loser_id)
        assert loser is not None and loser.status == "ready"
        assert loser.imported_rows == 0
        rows = session.exec(
            select(QuestionImportRow).where(QuestionImportRow.batch_id == loser_id)
        ).all()
        assert len(rows) == 2
        assert all(
            row.status == "valid"
            and row.created_question_id is None
            and row.created_question_version_id is None
            for row in rows
        )
        owner_id = second_actor_id if fail_first else first_actor_id
        assert all(v.submitted_by_id == owner_id for v in versions)


@pytest.mark.parametrize("fail_first", [False, True], ids=["repeat", "rollback"])
def test_concurrent_bulk_publication_is_atomic(isolated_engine, fail_first):
    db = isolated_engine
    with Session(db) as session:
        owner = create_user(session, role=UserRole.CONTRIBUTOR)
        first_admin = create_user(session, role=UserRole.ADMINISTRATOR)
        second_admin = create_user(session, role=UserRole.ADMINISTRATOR)
        certification, category = seed_catalog(session)
        batch_id = _make_batch(
            session, owner, certification, category, ("Alpha", "Beta")
        ).id
        receipt = commit_question_import_batch(session, batch_id=batch_id, actor=owner)
        question_ids = receipt.created_question_ids
        first_id, second_id = first_admin.id, second_admin.id

    def first_action(session):
        return publish_imported_questions(
            session, batch_id=batch_id, actor=_actor(session, first_id)
        )

    def second_action(session):
        return publish_imported_questions(
            session, batch_id=batch_id, actor=_actor(session, second_id)
        )

    def observe():
        with Session(db) as session:
            versions = session.exec(select(QuestionVersion)).all()
            assert len(versions) == 2
            assert all(
                (v.review_status, v.publication_status) == ("pending", "draft")
                for v in versions
            )

    first, second = _compete(
        db, first_action, second_action, observe=observe, fail_first=fail_first
    )
    if fail_first:
        assert first == "rolled-back"
        assert second.published_question_ids == question_ids
        assert second.already_published_count == 0
    else:
        assert first.published_question_ids == question_ids
        assert first.already_published_count == 0
        assert second.published_count == 0
        assert second.already_published_question_ids == question_ids
    assert second.all_published

    with Session(db) as session:
        versions = session.exec(select(QuestionVersion)).all()
        assert len(versions) == 2
        assert all(
            (v.review_status, v.publication_status) == ("approved", "active")
            for v in versions
        )
        reviewer_id = second_id if fail_first else first_id
        assert all(v.reviewed_by_id == reviewer_id for v in versions)
        assert all(v.reviewed_at is not None for v in versions)
        assert len(session.exec(select(AnswerOption)).all()) == 4


def test_retirement_blocks_competing_bulk_publication(isolated_engine):
    db = isolated_engine
    with Session(db) as session:
        owner = create_user(session, role=UserRole.CONTRIBUTOR)
        admin = create_user(session, role=UserRole.ADMINISTRATOR)
        certification, category = seed_catalog(session)
        batch_id = _make_batch(
            session, owner, certification, category, ("Alpha", "Beta")
        ).id
        receipt = commit_question_import_batch(session, batch_id=batch_id, actor=owner)
        first_question_id, second_question_id = receipt.created_question_ids
        admin_id = admin.id
        publish_question_draft(session, first_question_id, actor=admin)

    def first_action(session):
        return retire_question(session, first_question_id)

    def second_action(session):
        return publish_imported_questions(
            session, batch_id=batch_id, actor=_actor(session, admin_id)
        )

    def observe():
        with Session(db) as session:
            versions = session.exec(select(QuestionVersion)).all()
            assert {v.question_id: v.publication_status for v in versions} == {
                first_question_id: "active",
                second_question_id: "draft",
            }

    first, second = _compete(db, first_action, second_action, observe=observe)
    assert not first.already_retired
    assert second == "conflict"
    with Session(db) as session:
        versions = session.exec(select(QuestionVersion)).all()
        assert {
            v.question_id: (v.review_status, v.publication_status) for v in versions
        } == {
            first_question_id: ("approved", "retired"),
            second_question_id: ("pending", "draft"),
        }
        assert len(versions) == 2
