"""JHEP-248: concurrent answer writes and final submission integrity."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from sqlalchemy import text
from sqlmodel import Session, select
from test_exam_responses_db import SeededAttempt
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import (
    ExamAttempt,
    ExamQuestionGrade,
    ExamResponse,
    ExamResult,
)
from app.services.exam_attempt_service import (
    AttemptAlreadySubmittedError,
    ExamAttemptService,
    QuestionAlreadyLockedError,
    RecoveryRevisionConflictError,
)


def _prepare(db, mode, question_count):
    with Session(db) as session:
        bank = SeededAttempt(session)
        bank.cert.feedback_mode = mode

        questions = [
            bank.add_question(correct_positions=(1,)) for _ in range(question_count)
        ]

        created = bank.create_attempt([(qid, vid) for qid, vid, _ in questions])

        attempt = session.get(ExamAttempt, created.attempt_id)
        assert attempt is not None

        return (
            attempt.id,
            attempt.recovery_revision,
            [(vid, options[0]) for _, vid, options in questions],
        )


def _configure_transaction(session):
    session.execute(text("SET LOCAL statement_timeout = '20s'"))
    session.execute(text("SET LOCAL lock_timeout = '15s'"))


def _run_parallel(operation, count=8):
    barrier = Barrier(count, timeout=15)

    def invoke(index):
        return operation(index, barrier)

    with ThreadPoolExecutor(max_workers=count) as executor:
        return list(executor.map(invoke, range(count)))


@pytest.mark.parametrize("mode", ["immediate", "deferred"])
def test_concurrent_autosaves_recover_without_lost_answers(isolated_engine, mode):
    db = isolated_engine
    attempt_id, revision, questions = _prepare(db, mode, 8)

    def save(index, barrier):
        version_id, correct_option = questions[index]

        with Session(db) as session:
            _configure_transaction(session)

            attempt = session.get(ExamAttempt, attempt_id)
            assert attempt is not None

            service = ExamAttemptService(session)
            barrier.wait()

            try:
                saved = service.save_response(
                    attempt,
                    version_id,
                    selected_option_ids=[correct_option],
                    text_response=None,
                    expected_revision=revision,
                )

                assert saved is not None
                assert saved.selected_option_ids == [str(correct_option)]
                assert service.last_saved_revision == revision + 1

                return "saved", version_id

            except RecoveryRevisionConflictError:
                session.rollback()
                return "conflict", version_id

    outcomes = _run_parallel(save)

    successes = [version for state, version in outcomes if state == "saved"]

    conflicts = [version for state, version in outcomes if state == "conflict"]

    assert len(successes) == 1
    assert len(conflicts) == 7

    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)
        assert attempt.recovery_revision == revision + 1

        responses = session.exec(select(ExamResponse)).all()

        assert len(responses) == 1
        assert responses[0].question_version_id == successes[0]

    # Simulate clients refreshing the committed revision and
    # retrying their intended answers rather than discarding them.
    for offset, (version_id, correct_option) in enumerate(questions):
        with Session(db) as session:
            attempt = session.get(ExamAttempt, attempt_id)

            assert attempt.recovery_revision == revision + 1 + offset

            service = ExamAttemptService(session)

            feedback = service.submit_question(
                attempt,
                version_id,
                selected_option_ids=[correct_option],
                text_response=None,
                expected_revision=attempt.recovery_revision,
            )

            assert service.last_saved_revision == revision + 2 + offset
            assert feedback["feedback_released"] == (mode == "immediate")

            if mode == "immediate":
                assert feedback["is_correct"] is True
            else:
                assert feedback["is_correct"] is None

    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)

        assert attempt.recovery_revision == revision + 9

        responses = session.exec(select(ExamResponse)).all()

        assert len(responses) == 8

        expected = {version_id: [str(option_id)] for version_id, option_id in questions}

        assert {
            row.question_version_id: row.selected_option_ids for row in responses
        } == expected

        assert all(row.is_submitted for row in responses)

        ExamAttemptService(session).final_submit(
            attempt,
            expected_revision=attempt.recovery_revision,
        )

    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)
        grades = session.exec(select(ExamQuestionGrade)).all()
        results = session.exec(select(ExamResult)).all()

        assert attempt.status == "submitted"
        assert attempt.recovery_revision == revision + 10

        assert len(grades) == 8
        assert all(grade.outcome == "correct" for grade in grades)

        assert len(results) == 1
        assert results[0].points_earned == 8
        assert results[0].points_possible == 8
        assert results[0].score_pct == 100
        assert results[0].passed is True

    assert db.pool.checkedout() == 0

    print(
        f"\n{mode}: 1 initial save, 7 stale conflicts, "
        "8 preserved answers, 100% final score"
    )


@pytest.mark.parametrize("mode", ["immediate", "deferred"])
def test_concurrent_question_and_final_submission_are_unique(isolated_engine, mode):
    db = isolated_engine
    attempt_id, revision, questions = _prepare(db, mode, 1)
    version_id, correct_option = questions[0]

    def submit_question(index, barrier):
        with Session(db) as session:
            _configure_transaction(session)

            attempt = session.get(ExamAttempt, attempt_id)
            service = ExamAttemptService(session)

            barrier.wait()

            try:
                service.submit_question(
                    attempt,
                    version_id,
                    selected_option_ids=[correct_option],
                    text_response=None,
                )
                return "submitted"

            except QuestionAlreadyLockedError:
                session.rollback()
                return "duplicate"

    question_outcomes = _run_parallel(submit_question)

    assert question_outcomes.count("submitted") == 1
    assert question_outcomes.count("duplicate") == 7

    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)

        assert attempt.recovery_revision == revision + 1

        responses = session.exec(select(ExamResponse)).all()
        grades = session.exec(select(ExamQuestionGrade)).all()

        assert len(responses) == 1
        assert responses[0].is_submitted is True
        assert len(grades) == (1 if mode == "immediate" else 0)

    def submit_exam(index, barrier):
        with Session(db) as session:
            _configure_transaction(session)

            attempt = session.get(ExamAttempt, attempt_id)
            service = ExamAttemptService(session)

            barrier.wait()

            try:
                service.final_submit(attempt)
                return "submitted"

            except AttemptAlreadySubmittedError:
                session.rollback()
                return "duplicate"

    exam_outcomes = _run_parallel(submit_exam)

    assert exam_outcomes.count("submitted") == 1
    assert exam_outcomes.count("duplicate") == 7

    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)
        responses = session.exec(select(ExamResponse)).all()
        grades = session.exec(select(ExamQuestionGrade)).all()
        results = session.exec(select(ExamResult)).all()

        assert attempt.status == "submitted"
        assert attempt.recovery_revision == revision + 2

        assert len(responses) == 1
        assert responses[0].selected_option_ids == [str(correct_option)]
        assert responses[0].is_correct is True

        assert len(grades) == 1
        assert grades[0].outcome == "correct"

        assert len(results) == 1
        assert results[0].points_earned == 1
        assert results[0].points_possible == 1
        assert results[0].score_pct == 100
        assert results[0].passed is True

    assert db.pool.checkedout() == 0

    print(
        f"\n{mode}: 8 question submissions, 8 final submissions, "
        "1 response, 1 grade, 1 result"
    )
