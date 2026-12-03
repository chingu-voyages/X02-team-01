"""JHEP-235: final submission visibility, lock ordering and recovery."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic

import pytest
from sqlalchemy import text
from sqlmodel import Session, select
from test_exam_responses_db import SeededAttempt
from test_exam_submission_atomicity import _prepare_attempt, _snapshot
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import ExamAttempt
from app.services.exam_attempt_service import (
    AttemptAlreadySubmittedError,
    ExamAttemptService,
    RecoveryRevisionConflictError,
)


class InterruptedSubmissionError(RuntimeError):
    """Simulate an interruption after all final outcome writes are flushed."""


def _prepare_draft(db):
    with Session(db) as session:
        bank = SeededAttempt(session)
        bank.cert.feedback_mode = "deferred"
        question_id, version_id, options = bank.add_question(correct_positions=(1,))
        bank.create_attempt([(question_id, version_id)])
        attempt = session.exec(select(ExamAttempt)).one()
        attempt_id = attempt.id
        ExamAttemptService(session).save_response(
            attempt,
            version_id,
            selected_option_ids=[options[0]],
            text_response=None,
        )
        session.commit()
        return attempt_id, version_id, options[1]


def _observe_blocker(db, pids, waiting):
    deadline = monotonic() + 10
    poll = Event()
    with db.connect() as observer:
        while monotonic() < deadline:
            if observer.execute(
                text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                {"first": pids["first"], "second": pids["second"]},
            ).scalar_one():
                return
            if waiting.done():
                waiting.result()
                pytest.fail(
                    "Competing mutation completed without waiting for submission"
                )
            poll.wait(0.02)
    pytest.fail("No PostgreSQL attempt-lock contention observed")


@pytest.mark.parametrize(
    "scenario", ["duplicate", "stale_revision", "draft_save", "interrupted"]
)
def test_final_submission_serializes_competing_requests(
    isolated_engine, monkeypatch, scenario
):
    db = isolated_engine
    if scenario == "draft_save":
        attempt_id, version_id, replacement = _prepare_draft(db)
    else:
        attempt_id = _prepare_attempt(db, "deferred")
        version_id = replacement = None
    before = _snapshot(db, attempt_id)
    assert before["status"] == "in_progress"
    assert before["results"] == []
    assert before["grades"] == []
    assert before["response"][2] is (scenario != "draft_save")

    first_flushed = Event()
    release_first = Event()
    second_connected = Event()
    pids = {}
    original_mirror = ExamAttemptService._mirror_final_outcomes

    def pause_after_flush(self, attempt):
        original_mirror(self, attempt)
        self._session.flush()
        if self._session.info["submission_test"] == "first":
            first_flushed.set()
            assert release_first.wait(35), "First submission was not released"
            if scenario == "interrupted":
                raise InterruptedSubmissionError("submission interrupted before commit")

    monkeypatch.setattr(ExamAttemptService, "_mirror_final_outcomes", pause_after_flush)

    def request(label):
        with Session(db) as session:
            session.info["submission_test"] = label
            session.execute(text("SET LOCAL statement_timeout = '45s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            attempt = session.get(ExamAttempt, attempt_id)
            assert attempt is not None
            assert attempt.status == "in_progress"
            service = ExamAttemptService(session)
            if label == "first":
                if scenario == "interrupted":
                    with pytest.raises(InterruptedSubmissionError):
                        service.final_submit(
                            attempt, expected_revision=before["revision"]
                        )
                    assert not session.in_transaction()
                    return "rolled_back"
                service.final_submit(attempt, expected_revision=before["revision"])
                return "submitted"

            second_connected.set()
            if scenario == "draft_save":
                assert version_id is not None and replacement is not None
                with pytest.raises(AttemptAlreadySubmittedError):
                    service.save_response(
                        attempt,
                        version_id,
                        selected_option_ids=[replacement],
                        text_response=None,
                    )
                return "save_rejected"
            if scenario == "stale_revision":
                with pytest.raises(RecoveryRevisionConflictError):
                    service.final_submit(attempt, expected_revision=before["revision"])
                return "revision_conflict"
            if scenario == "duplicate":
                with pytest.raises(AttemptAlreadySubmittedError):
                    service.final_submit(attempt)
                return "duplicate_rejected"
            service.final_submit(attempt, expected_revision=before["revision"])
            return "submitted"

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(request, "first")
        try:
            assert first_flushed.wait(10), "First submission did not flush outcomes"
            second = workers.submit(request, "second")
            assert second_connected.wait(10), "Second request did not connect"
            assert pids["first"] != pids["second"]
            _observe_blocker(db, pids, second)
            # The first transaction has written the result and outcomes, but
            # a separate reader must still see the complete pre-submit state.
            assert _snapshot(db, attempt_id) == before
        finally:
            release_first.set()
        assert first.result(timeout=50) == (
            "rolled_back" if scenario == "interrupted" else "submitted"
        )
        assert (
            second.result(timeout=50)
            == {
                "duplicate": "duplicate_rejected",
                "stale_revision": "revision_conflict",
                "draft_save": "save_rejected",
                "interrupted": "submitted",
            }[scenario]
        )

    after = _snapshot(db, attempt_id)
    assert after["status"] == "submitted"
    assert after["submitted_at"] is not None
    assert after["revision"] == before["revision"] + 1
    assert len(after["results"]) == 1
    assert len(after["grades"]) == 1
    # A late save cannot alter the original selected answer.
    assert after["response"][:4] == before["response"][:4]
    if scenario == "draft_save":
        assert after["results"][0][1:] == (0, 1, False)
        assert after["grades"][0][1:3] == ("unanswered", 0)
        assert after["response"] == before["response"]
    else:
        assert after["results"][0][1:] == (1, 1, True)
        assert after["grades"][0][1:3] == ("correct", 1)
        assert after["response"][4] is True
        assert after["response"][5] is not None
