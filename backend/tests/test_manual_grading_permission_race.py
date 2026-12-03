"""JHEP-235: serialize grading authorization with account access changes."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from sqlalchemy import text
from sqlmodel import Session, select
from test_manual_grading_concurrency import _seed_two_responses
from test_manual_grading_concurrency_edges import _assert_blocked_by, _state_snapshot
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import User
from app.services import manual_grading_service as grading


@pytest.mark.parametrize(
    "change",
    ["revoke-permission", "demote-reviewer", "rollback-revocation"],
)
def test_grade_authorization_serializes_with_access_change(isolated_engine, change):
    db = isolated_engine
    attempt, version, _, _, reviewer = _seed_two_responses(db)
    with Session(db) as observer:
        before = _state_snapshot(observer, attempt, version)

    pids = {}
    connected = Event()

    def submit():
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[False] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            actor = session.get(User, reviewer)
            assert actor is not None
            # The uncommitted revocation is not visible to this initial read.
            assert grading.can_grade_response_type(actor, "short_answer")
            connected.set()
            return grading.submit_final_grade(
                session,
                actor=actor,
                attempt_id=attempt,
                question_version_id=version,
                score=1,
                feedback="Concurrent review",
            )

    with Session(db) as revoker:
        revoker.execute(text("SET LOCAL statement_timeout = '30s'"))
        pids[True] = revoker.execute(text("SELECT pg_backend_pid()")).scalar_one()
        target = revoker.exec(
            select(User).where(User.id == reviewer).with_for_update()
        ).one()
        if change == "demote-reviewer":
            target.role = "learner"
        else:
            target.grade_short_answers = False
        revoker.add(target)
        revoker.flush()

        with ThreadPoolExecutor(max_workers=1) as workers:
            future = workers.submit(submit)
            try:
                assert connected.wait(10), "Reviewer did not load its account"
                assert pids[True] != pids[False]
                _assert_blocked_by(db, pids, future)
                # No grade, audit history, or aggregate may be committed yet.
                with Session(db) as observer:
                    assert _state_snapshot(observer, attempt, version) == before
            finally:
                if change == "rollback-revocation":
                    revoker.rollback()
                else:
                    revoker.commit()

            if change == "rollback-revocation":
                assert future.result(timeout=30)["action"] == "graded"
            else:
                with pytest.raises(grading.GradingPermissionDeniedError):
                    future.result(timeout=30)

    with Session(db) as observer:
        account = observer.get(User, reviewer)
        assert account is not None
        after = _state_snapshot(observer, attempt, version)
        if change == "rollback-revocation":
            assert grading.can_grade_response_type(account, "short_answer")
            grade, response, result, history = after
            assert grade["outcome"] == "manually_graded"
            assert grade["points_earned"] == result["points_earned"] == 1
            assert response["graded_at"] is not None
            assert len(history) == 1
        else:
            assert not grading.can_grade_response_type(account, "short_answer")
            assert after == before
