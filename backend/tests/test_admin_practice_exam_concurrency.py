"""JHEP-235: practice exam configuration conflicts on real PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic

import pytest
from sqlalchemy import event, text
from sqlmodel import Session
from test_admin_practice_exams_api import _eligible_question, _scope, _user
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import PracticeExam
from app.schemas.admin_practice_exam import (
    PracticeExamConfigurationUpdate,
    PracticeExamCreate,
)
from app.services.admin_practice_exam_service import (
    PracticeExamConfigurationConflictError,
    create_practice_exam,
    delete_practice_exam,
    get_practice_exam,
    set_practice_exam_publication,
    update_practice_exam,
)


class InterruptedEditError(RuntimeError):
    """Simulate a failed transaction after flushing the configuration."""


def _observe_blocker(db, pids, waiting):
    deadline = monotonic() + 10
    poll = Event()
    with db.connect() as observer:
        while monotonic() < deadline:
            if observer.execute(
                text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                pids,
            ).scalar_one():
                return
            if waiting.done():
                waiting.result()
                pytest.fail("Competing edit completed without waiting for the row lock")
            poll.wait(0.02)
    pytest.fail("No PostgreSQL practice exam lock contention observed")


@pytest.mark.parametrize(
    "scenario",
    [
        "stale-edit",
        "rollback",
        "publish-first",
        "edit-first-publish",
        "edit-first-delete",
    ],
)
def test_practice_exam_configuration_serializes_competing_edits(
    isolated_engine, scenario
):
    db = isolated_engine
    with Session(db) as session:
        admin = _user(session)
        cert, category = _scope(session)
        _eligible_question(session, cert, category, admin)
        initial = create_practice_exam(
            session,
            PracticeExamCreate(
                certification_id=cert.id,
                category_id=category.id,
                name="Original exam",
                question_count=1,
            ),
        )
    exam_id = initial.id
    assert initial.status == "draft"
    assert initial.readiness.ready

    def payload(*, name, count, token):
        return PracticeExamConfigurationUpdate(
            certification_id=initial.certification_id,
            category_id=initial.category_id,
            name=name,
            question_count=count,
            expected_configuration_token=token,
        )

    first_flushed = Event()
    second_connected = Event()
    release_first = Event()
    pids = {}

    def pause_before_commit(session):
        session.flush()
        first_flushed.set()
        assert release_first.wait(25), "First transaction was not released"
        if scenario == "rollback":
            raise InterruptedEditError("edit interrupted before commit")

    def mutate(label):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            # Keep the old ORM instance alive. The lock query must refresh
            # it rather than compare against a stale identity-map entry.
            cached = session.get(PracticeExam, exam_id)
            assert cached is not None
            assert (cached.name, cached.question_count, cached.status) == (
                "Original exam",
                1,
                "draft",
            )
            if label == "first":
                event.listen(session, "before_commit", pause_before_commit, once=True)
                if scenario == "publish-first":
                    return set_practice_exam_publication(
                        session,
                        exam_id,
                        is_published=True,
                        expected_configuration_token=initial.configuration_token,
                    )
                edit = payload(
                    name="Original exam", count=2, token=initial.configuration_token
                )
                if scenario == "rollback":
                    with pytest.raises(InterruptedEditError):
                        update_practice_exam(session, exam_id, edit)
                    assert not session.in_transaction()
                    return None
                return update_practice_exam(session, exam_id, edit)

            second_connected.set()
            if scenario in ("edit-first-publish", "edit-first-delete"):
                with pytest.raises(PracticeExamConfigurationConflictError):
                    if scenario == "edit-first-publish":
                        set_practice_exam_publication(
                            session,
                            exam_id,
                            is_published=True,
                            expected_configuration_token=initial.configuration_token,
                        )
                    else:
                        delete_practice_exam(
                            session,
                            exam_id,
                            expected_configuration_token=initial.configuration_token,
                        )
                assert not session.in_transaction()
                return None
            edit = payload(
                name="Second administrator", count=1, token=initial.configuration_token
            )
            if scenario != "rollback":
                with pytest.raises(PracticeExamConfigurationConflictError):
                    update_practice_exam(session, exam_id, edit)
                assert not session.in_transaction()
                return None
            return update_practice_exam(session, exam_id, edit)

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(mutate, "first")
        try:
            assert first_flushed.wait(10), "First mutation did not reach commit"
            second = workers.submit(mutate, "second")
            assert second_connected.wait(10), "Second mutation did not connect"
            assert pids["first"] != pids["second"]
            _observe_blocker(db, pids, second)
            with Session(db) as observer:
                assert get_practice_exam(observer, exam_id) == initial
        finally:
            release_first.set()
        first_result = first.result(timeout=35)
        second_result = second.result(timeout=35)

    with Session(db) as session:
        saved = get_practice_exam(session, exam_id)
        assert saved.configuration_token != initial.configuration_token
        if scenario == "rollback":
            assert first_result is None
            assert saved == second_result
            assert (saved.name, saved.question_count, saved.status) == (
                "Second administrator",
                1,
                "draft",
            )
        else:
            assert second_result is None
            assert saved == first_result
            assert (saved.name, saved.question_count, saved.status) == (
                "Original exam",
                1 if scenario == "publish-first" else 2,
                "published" if scenario == "publish-first" else "draft",
            )

        # A fresh token permits a deliberate subsequent edit of a draft.
        if saved.status == "draft":
            reviewed = update_practice_exam(
                session,
                exam_id,
                payload(
                    name="Reviewed configuration",
                    count=saved.question_count,
                    token=saved.configuration_token,
                ),
            )
            assert reviewed.name == "Reviewed configuration"
            assert reviewed.configuration_token != saved.configuration_token


def test_eight_competing_configuration_edits(isolated_engine):
    from threading import Barrier

    db = isolated_engine

    with Session(db) as session:
        admin = _user(session)
        cert, category = _scope(session)
        _eligible_question(session, cert, category, admin)

        initial = create_practice_exam(
            session,
            PracticeExamCreate(
                certification_id=cert.id,
                category_id=category.id,
                name="Original configuration",
                question_count=1,
            ),
        )

    barrier = Barrier(8, timeout=15)

    def edit(index):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '20s'"))
            session.execute(text("SET LOCAL lock_timeout = '15s'"))

            cached = session.get(PracticeExam, initial.id)

            assert cached is not None
            assert cached.name == initial.name

            payload = PracticeExamConfigurationUpdate(
                certification_id=initial.certification_id,
                category_id=initial.category_id,
                name=f"Administrator edit {index}",
                question_count=1,
                expected_configuration_token=initial.configuration_token,
            )

            barrier.wait()

            try:
                updated = update_practice_exam(session, initial.id, payload)
                return "updated", updated

            except PracticeExamConfigurationConflictError:
                assert not session.in_transaction()
                return "conflict", None

    with ThreadPoolExecutor(max_workers=8) as workers:
        outcomes = list(workers.map(edit, range(8)))

    successful = [result for status, result in outcomes if status == "updated"]

    assert len(successful) == 1

    assert sum(status == "conflict" for status, _ in outcomes) == 7

    with Session(db) as session:
        saved = get_practice_exam(session, initial.id)

        assert saved == successful[0]
        assert saved.configuration_token != initial.configuration_token
        assert saved.status == "draft"
        assert saved.question_count == 1
        assert saved.readiness.ready

    assert db.pool.checkedout() == 0

    print("\n8 configuration edits: 1 committed, 7 stale edits rejected")
