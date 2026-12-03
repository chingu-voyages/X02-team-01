"""JHEP-235: preserve revision history, lock granularity and rollback."""

from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Event
from time import monotonic

import pytest
from sqlalchemy import text
from sqlmodel import Session, select
from test_manual_grading_concurrency import _seed_two_responses
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import (
    ExamQuestionGrade,
    ExamResponse,
    ExamResult,
    ManualGradeHistory,
    User,
)
from app.services import manual_grading_service as grading


def _submit(session, attempt_id, version_id, actor_id, score, feedback):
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


def _read_state(session, attempt_id, version_id):
    grade = session.exec(
        select(ExamQuestionGrade).where(
            ExamQuestionGrade.attempt_id == attempt_id,
            ExamQuestionGrade.question_version_id == version_id,
        )
    ).one()
    response = session.exec(
        select(ExamResponse).where(
            ExamResponse.attempt_id == attempt_id,
            ExamResponse.question_version_id == version_id,
        )
    ).one()
    result = session.exec(
        select(ExamResult).where(ExamResult.attempt_id == attempt_id)
    ).one()
    history = session.exec(
        select(ManualGradeHistory).where(
            ManualGradeHistory.attempt_id == attempt_id,
            ManualGradeHistory.question_version_id == version_id,
        )
    ).all()
    return grade, response, result, history


def _state_snapshot(session, attempt_id, version_id):
    grade, response, result, history = _read_state(session, attempt_id, version_id)
    return (
        grade.model_dump(),
        response.model_dump(),
        result.model_dump(),
        {entry.id: entry.model_dump() for entry in history},
    )


def _pause_first_recalculation(monkeypatch):
    reached = Event()
    release = Event()
    original = grading._recalculate_attempt_result

    def coordinated(session, attempt_id):
        original(session, attempt_id)
        if session.info.get("pause_grading"):
            reached.set()
            assert release.wait(30), "First transaction was not released"

    monkeypatch.setattr(grading, "_recalculate_attempt_result", coordinated)
    return reached, release


def _thread_grade(db, target, *, pause=False, connected=None, pids=None):
    with Session(db) as session:
        session.info["pause_grading"] = pause
        session.execute(text("SET LOCAL statement_timeout = '30s'"))
        if pids is not None:
            pids[pause] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
        if connected is not None:
            connected.set()
        return _submit(session, *target)


def _assert_blocked_by(db, pids, future):
    deadline = monotonic() + 10
    with db.connect() as observer:
        while True:
            blocked = observer.execute(
                text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                {"first": pids[True], "second": pids[False]},
            ).scalar_one()
            if blocked:
                return
            if future.done():
                future.result()
                pytest.fail("Second reviewer completed without waiting for first")
            assert monotonic() < deadline, "No PostgreSQL lock wait observed"
            # Poll an observable database condition rather than assume a delay
            # establishes concurrency.
            Event().wait(0.02)


@pytest.mark.parametrize(
    "already_graded", [False, True], ids=["first-grade", "revision"]
)
def test_same_question_concurrent_grades_preserve_history(
    isolated_engine, monkeypatch, already_graded
):
    db = isolated_engine
    attempt, version, _, admin, reviewer = _seed_two_responses(db)
    if already_graded:
        with Session(db) as session:
            action = _submit(session, attempt, version, admin, 0, "original")["action"]
            assert action == "graded"

    reached, release = _pause_first_recalculation(monkeypatch)
    connected = Event()
    pids = {}
    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(
            _thread_grade,
            db,
            (attempt, version, admin, 2, "first"),
            pause=True,
            pids=pids,
        )
        try:
            assert reached.wait(10), "First reviewer never recalculated"
            second = workers.submit(
                _thread_grade,
                db,
                (attempt, version, reviewer, 1, "second"),
                connected=connected,
                pids=pids,
            )
            assert connected.wait(10), "Second reviewer never connected"
            assert pids[True] != pids[False]
            _assert_blocked_by(db, pids, second)
        finally:
            release.set()
        first_action = "revised" if already_graded else "graded"
        assert first.result(timeout=30)["action"] == first_action
        assert second.result(timeout=30)["action"] == "revised"

    with Session(db) as session:
        grade, response, result, history = _read_state(session, attempt, version)
        assert grade.outcome == "manually_graded"
        assert grade.points_earned == 1
        assert grade.graded_by_id == reviewer
        assert grade.feedback == "second"
        assert response.graded_at is not None
        assert grade.graded_at is not None
        expected = {
            (admin, first_action, 2, "first"),
            (reviewer, "revised", 1, "second"),
        }
        if already_graded:
            expected.add((admin, "graded", 0, "original"))
        assert len(history) == len(expected)
        actual = {(h.graded_by_id, h.action, h.score, h.feedback) for h in history}
        assert actual == expected
        assert result.points_earned == 1
        assert result.points_possible == 2
        assert result.score_pct == Decimal("50.0000")
        assert result.passed is False


def test_different_attempts_can_be_graded_independently(isolated_engine, monkeypatch):
    db = isolated_engine
    attempt_a, version_a, _, admin_a, _ = _seed_two_responses(db)
    attempt_b, version_b, _, admin_b, _ = _seed_two_responses(db)
    reached, release = _pause_first_recalculation(monkeypatch)
    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(
            _thread_grade, db, (attempt_a, version_a, admin_a, 2, "first"), pause=True
        )
        try:
            assert reached.wait(10), "First reviewer never recalculated"
            second = workers.submit(
                _thread_grade, db, (attempt_b, version_b, admin_b, 1, "second")
            )
            # B must complete while A's transaction is deliberately held open.
            assert second.result(timeout=10)["action"] == "graded"
            assert not first.done()
            with Session(db) as session:
                grade, _, result, history = _read_state(session, attempt_b, version_b)
                assert grade.points_earned == result.points_earned == 1
                assert len(history) == 1
        finally:
            release.set()
        assert first.result(timeout=30)["action"] == "graded"

    with Session(db) as session:
        grade, _, result, history = _read_state(session, attempt_a, version_a)
        assert grade.points_earned == result.points_earned == 2
        assert len(history) == 1
        assert result.passed is True


@pytest.mark.parametrize(
    "already_graded", [False, True], ids=["first-grade", "revision"]
)
def test_recalculation_failure_rolls_back_grade_history_and_result(
    isolated_engine, monkeypatch, already_graded
):
    db = isolated_engine
    attempt, version, _, admin, reviewer = _seed_two_responses(db)
    with Session(db) as session:
        if already_graded:
            _submit(session, attempt, version, admin, 2, "original")
        before = _state_snapshot(session, attempt, version)

    original = grading._recalculate_attempt_result

    def fail_after_flush(session, attempt_id):
        original(session, attempt_id)
        session.flush()
        raise RuntimeError("synthetic recalculation failure")

    with Session(db) as session:
        with monkeypatch.context() as patch:
            patch.setattr(grading, "_recalculate_attempt_result", fail_after_flush)
            with pytest.raises(RuntimeError, match="synthetic recalculation failure"):
                _submit(session, attempt, version, reviewer, 1, "failed")
        # The service must roll back itself, not rely on session.close().
        assert not session.in_transaction()
        with Session(db) as observer:
            assert _state_snapshot(observer, attempt, version) == before
        # The same session must remain usable after the failed transaction.
        action = _submit(session, attempt, version, reviewer, 1, "retry")["action"]
        assert action == ("revised" if already_graded else "graded")

    with Session(db) as session:
        grade, response, result, history = _read_state(session, attempt, version)
        assert grade.points_earned == result.points_earned == 1
        assert grade.feedback == "retry"
        assert response.graded_at is not None
        assert grade.graded_at is not None
        assert result.points_possible == 2
        assert result.score_pct == Decimal("50.0000")
        assert result.passed is False
        assert len(history) == (2 if already_graded else 1)
        assert {h.feedback for h in history} == (
            {"original", "retry"} if already_graded else {"retry"}
        )
