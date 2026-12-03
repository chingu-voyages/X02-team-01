"""JHEP-235: final submission must commit all changes or none."""

import pytest
from sqlmodel import Session, select
from test_exam_responses_db import SeededAttempt
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import ExamAttempt, ExamQuestionGrade, ExamResponse, ExamResult
from app.services.exam_attempt_service import (
    AttemptAlreadySubmittedError,
    ExamAttemptService,
)
from app.services.grading_service import GradingService


class InjectedGradingError(RuntimeError):
    pass


def _prepare_attempt(db, mode):
    with Session(db) as session:
        bank = SeededAttempt(session)
        bank.cert.feedback_mode = mode
        question_id, version_id, options = bank.add_question(correct_positions=(1,))
        bank.create_attempt([(question_id, version_id)])
        attempt = session.exec(select(ExamAttempt)).one()
        attempt_id = attempt.id
        ExamAttemptService(session).submit_question(
            attempt,
            version_id,
            selected_option_ids=[options[0]],
            text_response=None,
        )
        session.commit()
        return attempt_id


def _snapshot(db, attempt_id):
    # A separate connection observes only committed data, not the caller's
    # ORM identity map or uncommitted changes.
    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)
        assert attempt is not None
        response = session.exec(
            select(ExamResponse).where(ExamResponse.attempt_id == attempt_id)
        ).one()
        grades = session.exec(
            select(ExamQuestionGrade).where(ExamQuestionGrade.attempt_id == attempt_id)
        ).all()
        results = session.exec(
            select(ExamResult).where(ExamResult.attempt_id == attempt_id)
        ).all()
        return {
            "status": attempt.status,
            "submitted_at": attempt.submitted_at,
            "revision": attempt.recovery_revision,
            "response": (
                response.id,
                tuple(response.selected_option_ids or []),
                response.is_submitted,
                response.question_submitted_at,
                response.is_correct,
                response.graded_at,
            ),
            "grades": [
                (grade.id, grade.outcome, grade.points_earned, grade.max_points)
                for grade in grades
            ],
            "results": [
                (result.id, result.points_earned, result.points_possible, result.passed)
                for result in results
            ],
        }


@pytest.mark.parametrize(
    ("mode", "failure_stage"),
    [
        ("deferred", "before_grading"),
        ("deferred", "after_grading"),
        ("immediate", "after_grading"),
    ],
)
def test_final_submission_failure_rolls_back_and_allows_retry(
    isolated_engine, monkeypatch, mode, failure_stage
):
    db = isolated_engine
    attempt_id = _prepare_attempt(db, mode)
    before = _snapshot(db, attempt_id)
    assert before["status"] == "in_progress"
    assert before["submitted_at"] is None
    assert before["results"] == []
    assert before["response"][2] is True
    if mode == "immediate":
        assert len(before["grades"]) == 1
        assert before["response"][4] is True
    else:
        assert before["grades"] == []
        assert before["response"][4] is None

    real_grade = GradingService.grade_attempt

    def fail_grading(self, target_id, **kwargs):
        if failure_stage == "after_grading":
            real_grade(self, target_id, **kwargs)
            # Force pending SQL to execute before injecting the failure.
            self._session.flush()
        raise InjectedGradingError(failure_stage)

    with monkeypatch.context() as patch:
        patch.setattr(GradingService, "grade_attempt", fail_grading)
        with Session(db) as session:
            attempt = session.get(ExamAttempt, attempt_id)
            with pytest.raises(InjectedGradingError, match=failure_stage):
                ExamAttemptService(session).final_submit(
                    attempt, expected_revision=before["revision"]
                )

    # Closing the failed request cannot undo an earlier committed transaction.
    # A new connection must see exactly the original saved attempt.
    assert _snapshot(db, attempt_id) == before

    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)
        result = ExamAttemptService(session).final_submit(
            attempt, expected_revision=before["revision"]
        )
        assert (result.points_earned, result.points_possible, result.passed) == (
            1,
            1,
            True,
        )

    after = _snapshot(db, attempt_id)
    assert after["status"] == "submitted"
    assert after["submitted_at"] is not None
    assert after["revision"] == before["revision"] + 1
    assert len(after["results"]) == 1
    assert len(after["grades"]) == 1
    assert after["grades"][0][1:3] == ("correct", 1)
    assert after["response"][4] is True
    assert after["response"][5] is not None
    if mode == "immediate":
        assert after["grades"] == before["grades"]
        assert after["response"] == before["response"]

    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)
        with pytest.raises(AttemptAlreadySubmittedError):
            ExamAttemptService(session).final_submit(attempt)
    assert _snapshot(db, attempt_id) == after
