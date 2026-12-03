"""JHEP-235: reproduce lost updates using independent PostgreSQL transactions."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from decimal import Decimal
from threading import Event
from time import monotonic
from uuid import uuid4

from sqlalchemy import text
from sqlmodel import Session, select
from test_short_answer_ai_worker import isolated_engine as isolated_engine
from test_short_answer_ai_worker import seed

from app.models import (
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    ExamResult,
    ManualGradeHistory,
    Question,
    QuestionVersion,
    TextAnswerKey,
    User,
)
from app.services import manual_grading_service as grading


def _seed_two_responses(db):
    attempt_id, first_version_id, _ = seed(db, attempt_status="submitted")
    with Session(db) as session:
        attempt = session.get(ExamAttempt, attempt_id)
        first_version = session.get(QuestionVersion, first_version_id)
        assert attempt is not None and first_version is not None
        author_id = first_version.submitted_by_id
        reviewer = User(
            email=f"concurrency-{uuid4().hex}@example.test",
            role="contributor",
            grade_short_answers=True,
        )
        question = Question(
            certification_id=attempt.certification_id,
            difficulty="easy",
            created_by_id=author_id,
        )
        attempt.question_count = 2
        attempt.passing_threshold_pct = 70
        session.add_all([attempt, reviewer, question])
        session.flush()
        second_version = QuestionVersion(
            question_id=question.id,
            version_number=1,
            question_text="Explain another concept.",
            question_type="short_answer",
            submitted_by_id=author_id,
        )
        session.add(second_version)
        session.flush()
        second_version_id = second_version.id
        session.add_all(
            [
                ExamAttemptQuestion(
                    attempt_id=attempt_id,
                    question_id=question.id,
                    question_version_id=second_version_id,
                    position=2,
                ),
                ExamResponse(
                    attempt_id=attempt_id,
                    question_id=question.id,
                    question_version_id=second_version_id,
                    position=2,
                    text_response="A partial explanation.",
                    is_submitted=True,
                    question_submitted_at=datetime.now(UTC),
                ),
                TextAnswerKey(
                    question_version_id=second_version_id,
                    expected_answer="A complete explanation.",
                    max_points=2,
                ),
                ExamQuestionGrade(
                    attempt_id=attempt_id,
                    question_id=first_version.question_id,
                    question_version_id=first_version_id,
                    outcome="ungraded",
                    points_earned=0,
                    max_points=2,
                ),
                ExamQuestionGrade(
                    attempt_id=attempt_id,
                    question_id=question.id,
                    question_version_id=second_version_id,
                    outcome="ungraded",
                    points_earned=0,
                    max_points=2,
                ),
                ExamResult(
                    attempt_id=attempt_id,
                    points_earned=0,
                    points_possible=0,
                    score_pct=0,
                    threshold_pct=70,
                    passed=None,
                ),
            ]
        )
        ids = (
            attempt_id,
            first_version_id,
            second_version_id,
            author_id,
            reviewer.id,
        )
        session.commit()
        return ids


def test_concurrent_grades_keep_complete_attempt_result(isolated_engine, monkeypatch):
    db = isolated_engine
    attempt_id, first_version, second_version, admin_id, reviewer_id = (
        _seed_two_responses(db)
    )
    first_recalculated = Event()
    release_first = Event()
    first_finished = Event()
    second_connected = Event()
    second_recalculated = Event()
    pids = {}
    original_recalculate = grading._recalculate_attempt_result

    def coordinated_recalculate(session, target_attempt):
        original_recalculate(session, target_attempt)
        if session.info["reviewer"] == "first":
            first_recalculated.set()
            assert release_first.wait(25), "First transaction was not released"
        else:
            second_recalculated.set()
            # On the buggy path, make the stale aggregate commit last.
            assert first_finished.wait(25), "First transaction did not finish"

    monkeypatch.setattr(grading, "_recalculate_attempt_result", coordinated_recalculate)

    def grade(label, actor_id, version_id, score):
        try:
            with Session(db) as session:
                session.info["reviewer"] = label
                session.execute(text("SET LOCAL statement_timeout = '30s'"))
                pids[label] = session.execute(
                    text("SELECT pg_backend_pid()")
                ).scalar_one()
                actor = session.get(User, actor_id)
                assert actor is not None
                if label == "second":
                    second_connected.set()
                return grading.submit_final_grade(
                    session,
                    actor=actor,
                    attempt_id=attempt_id,
                    question_version_id=version_id,
                    score=score,
                    feedback=label,
                )
        finally:
            if label == "first":
                first_finished.set()

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(grade, "first", admin_id, first_version, 2)
        try:
            assert first_recalculated.wait(10), "First reviewer never recalculated"
            second = workers.submit(grade, "second", reviewer_id, second_version, 1)
            assert second_connected.wait(10), "Second reviewer never connected"
            assert pids["first"] != pids["second"]
            # Observe a real database lock wait (fixed path) or a second
            # recalculation before commit (buggy path). No timing-based guess.
            deadline = monotonic() + 10
            with db.connect() as observer:
                while not second_recalculated.is_set():
                    blocked = observer.execute(
                        text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                        {"first": pids["first"], "second": pids["second"]},
                    ).scalar_one()
                    if blocked:
                        break
                    if second.done():
                        second.result()
                        raise AssertionError("Second reviewer bypassed recalculation")
                    assert monotonic() < deadline, "No observable concurrency overlap"
                    second_recalculated.wait(0.02)
        finally:
            release_first.set()
        assert first.result(timeout=30)["action"] == "graded"
        assert second.result(timeout=30)["action"] == "graded"

    with Session(db) as session:
        grades = session.exec(
            select(ExamQuestionGrade).where(ExamQuestionGrade.attempt_id == attempt_id)
        ).all()
        assert {g.question_version_id: g.points_earned for g in grades} == {
            first_version: 2,
            second_version: 1,
        }
        assert all(g.outcome == "manually_graded" for g in grades)
        history = session.exec(
            select(ManualGradeHistory).where(
                ManualGradeHistory.attempt_id == attempt_id
            )
        ).all()
        assert {(h.graded_by_id, h.action, h.score) for h in history} == {
            (admin_id, "graded", 2),
            (reviewer_id, "graded", 1),
        }
        assert len(history) == 2
        result = session.exec(
            select(ExamResult).where(ExamResult.attempt_id == attempt_id)
        ).one()
        assert result.points_earned == 3
        assert result.points_possible == 4
        assert result.score_pct == Decimal("75.0000")
        assert result.passed is True
