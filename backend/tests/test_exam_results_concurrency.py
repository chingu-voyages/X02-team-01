"""JHEP-237: results and pinned review use one committed grading snapshot."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic

import pytest
from sqlalchemy import text
from sqlmodel import Session
from test_manual_grading_concurrency import _seed_two_responses
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import ExamAttempt, User
from app.schemas.exam import ResultsOut
from app.services import exam_attempt_service as attempts
from app.services import manual_grading_service as grading


def _connect(session, label, pids):
    session.execute(text("SET LOCAL statement_timeout = '30s'"))
    pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()


def _wait_for_lock(db, pids, *, holder, waiter, future):
    deadline = monotonic() + 10
    with db.connect() as observer:
        while True:
            blocked = observer.execute(
                text("SELECT :holder = ANY(pg_blocking_pids(:waiter))"),
                {"holder": pids[holder], "waiter": pids[waiter]},
            ).scalar_one()
            if blocked:
                return
            if future.done():
                future.result()
                pytest.fail("Operation completed without waiting for the attempt lock")
            assert monotonic() < deadline, "No PostgreSQL attempt lock wait observed"
            Event().wait(0.02)


def _grade(session, attempt_id, version_id, actor_id, score, feedback):
    actor = session.get(User, actor_id)
    assert actor is not None
    return grading.submit_final_grade(
        session,
        actor=actor,
        attempt_id=attempt_id,
        question_version_id=version_id,
        score=score,
        feedback=feedback,
    )


def _read(session, attempt_id):
    attempt = session.get(ExamAttempt, attempt_id)
    assert attempt is not None
    return ResultsOut.model_validate(
        attempts.ExamAttemptService(session).results_payload(attempt)
    )


def _assert_snapshot(result, first_version, second_version, *, committed):
    assert result.question_count == 2
    assert [row.position for row in result.questions] == [1, 2]
    assert result.review_questions is not None
    assert [row.position for row in result.review_questions] == [1, 2]
    assert [row.question_version_id for row in result.review_questions] == [
        first_version,
        second_version,
    ]
    rows = {row.question_version_id: row for row in result.questions}
    assert set(rows) == {first_version, second_version}
    assert all(row.attempt_id == result.attempt_id for row in rows.values())
    assert rows[first_version].learner_response == "Protects information in transit."
    assert rows[second_version].learner_response == "A partial explanation."
    assert rows[second_version].status == "graded"
    assert rows[second_version].outcome == "manually_graded"
    assert rows[second_version].points_earned == 1
    assert rows[second_version].max_points == 2
    assert rows[second_version].feedback == "existing grade"
    assert result.review_questions[1].status == "manually_graded"
    if committed:
        assert result.points_earned == 3
        assert result.points_possible == 4
        assert result.score_percent == 75
        assert result.passed is True
        assert result.grading_complete is True
        assert result.pending_manual_grading_count == 0
        assert rows[first_version].status == "graded"
        assert rows[first_version].outcome == "manually_graded"
        assert rows[first_version].points_earned == 2
        assert rows[first_version].max_points == 2
        assert rows[first_version].feedback == "new grade"
        assert result.review_questions[0].status == "manually_graded"
    else:
        assert result.points_earned == 1
        assert result.points_possible == 2
        assert result.score_percent == 50
        assert result.passed is None
        assert result.grading_complete is False
        assert result.pending_manual_grading_count == 1
        assert rows[first_version].status == "pending_manual_grading"
        assert rows[first_version].outcome == "ungraded"
        assert rows[first_version].feedback is None
        assert result.review_questions[0].status == "pending_manual_grading"


def _setup(db):
    attempt, first, second, admin, reviewer = _seed_two_responses(db)
    with Session(db) as session:
        _grade(session, attempt, second, reviewer, 1, "existing grade")
    return attempt, first, second, admin


@pytest.mark.parametrize("rollback", [False, True], ids=["commit", "rollback"])
def test_results_wait_for_inflight_manual_grade(isolated_engine, monkeypatch, rollback):
    db = isolated_engine
    attempt_id, first, second, admin = _setup(db)
    reached = Event()
    release = Event()
    reader_connected = Event()
    pids = {}
    original = grading._recalculate_attempt_result

    def pause_after_recalculation(session, target):
        original(session, target)
        session.flush()
        reached.set()
        assert release.wait(25), "Grading transaction was not released"
        if rollback:
            raise RuntimeError("synthetic grading rollback")

    monkeypatch.setattr(
        grading, "_recalculate_attempt_result", pause_after_recalculation
    )

    def write():
        with Session(db) as session:
            _connect(session, "writer", pids)
            return _grade(session, attempt_id, first, admin, 2, "new grade")

    def read():
        with Session(db) as session:
            _connect(session, "reader", pids)
            reader_connected.set()
            return _read(session, attempt_id)

    with ThreadPoolExecutor(max_workers=2) as workers:
        writer = workers.submit(write)
        try:
            assert reached.wait(10), "Grading transaction never reached recalculation"
            reader = workers.submit(read)
            assert reader_connected.wait(10), "Reader never connected"
            assert pids["writer"] != pids["reader"]
            _wait_for_lock(db, pids, holder="writer", waiter="reader", future=reader)
        finally:
            release.set()
        if rollback:
            with pytest.raises(RuntimeError, match="synthetic grading rollback"):
                writer.result(timeout=30)
        else:
            assert writer.result(timeout=30)["action"] == "graded"
        snapshot = reader.result(timeout=30)

    _assert_snapshot(snapshot, first, second, committed=not rollback)
    with Session(db) as session:
        assert _read(session, attempt_id) == snapshot


def test_results_hold_shared_lock_until_pinned_review_is_read(
    isolated_engine, monkeypatch
):
    db = isolated_engine
    attempt_id, first, second, admin = _setup(db)
    reached = Event()
    release = Event()
    writer_connected = Event()
    pids = {}
    original = attempts.completed_review_payload

    def pause_before_pinned_read(session, attempt):
        if session.info.get("pause_review_read"):
            reached.set()
            assert release.wait(25), "Results transaction was not released"
        return original(session, attempt)

    monkeypatch.setattr(attempts, "completed_review_payload", pause_before_pinned_read)

    def read(pause):
        with Session(db) as session:
            session.info["pause_review_read"] = pause
            if pause:
                _connect(session, "reader", pids)
            else:
                session.execute(text("SET LOCAL statement_timeout = '30s'"))
            return _read(session, attempt_id)

    def write():
        with Session(db) as session:
            _connect(session, "writer", pids)
            writer_connected.set()
            return _grade(session, attempt_id, first, admin, 2, "new grade")

    with ThreadPoolExecutor(max_workers=3) as workers:
        reader = workers.submit(read, True)
        try:
            assert reached.wait(10), "Results never reached the pinned review read"
            # Independent readers of the same attempt must share the lock.
            # Start this reader before the exclusive writer queues for the lock.
            parallel = workers.submit(read, False)
            _assert_snapshot(
                parallel.result(timeout=10), first, second, committed=False
            )
            assert not reader.done()
            writer = workers.submit(write)
            assert writer_connected.wait(10), "Writer never connected"
            assert pids["reader"] != pids["writer"]
            _wait_for_lock(db, pids, holder="reader", waiter="writer", future=writer)
        finally:
            release.set()
        _assert_snapshot(reader.result(timeout=30), first, second, committed=False)
        assert writer.result(timeout=30)["action"] == "graded"

    with Session(db) as session:
        _assert_snapshot(_read(session, attempt_id), first, second, committed=True)
