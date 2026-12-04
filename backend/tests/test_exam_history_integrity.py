"""JHEP-199: real starts, retakes, edits, version pinning, and manual grades."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from sqlmodel import select
from test_exam_history_db import postgres_session as postgres_session

from app.models import (
    AnswerOption,
    Category,
    Certification,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResult,
    PracticeExam,
    Question,
    QuestionVersion,
    TextAnswerKey,
    User,
)
from app.repositories.exam_history_repository import list_completed_exams
from app.services.exam_attempt_service import ExamAttemptService
from app.services.exam_question_review_service import ExamQuestionReviewService
from app.services.exam_review_service import completed_review_payload
from app.services.exam_service import ExamAttemptNotFoundError
from app.services.manual_grading_service import submit_final_grade
from app.services.published_exam_service import (
    PracticeExamUnavailableError,
    PublishedExamService,
)


def _catalog(session, mode):
    learner = User(email=f"history-{uuid4().hex}@example.com")
    cert = Certification(
        name="Original certification",
        code=uuid4().hex,
        passing_threshold_pct=50,
        feedback_mode=mode,
        is_published=True,
    )
    session.add_all([learner, cert])
    session.flush()
    category = Category(
        certification_id=cert.id, name="Original category", is_published=True
    )
    session.add(category)
    session.flush()
    exam = PracticeExam(
        certification_id=cert.id,
        category_id=category.id,
        name="Original exam title",
        question_count=1,
        status="published",
    )
    question = Question(
        certification_id=cert.id,
        category_id=category.id,
        difficulty="easy",
        created_by_id=learner.id,
    )
    session.add_all([exam, question])
    session.flush()
    return learner, cert, category, exam, question


def _version(session, question, actor, number, *, written=False):
    version = QuestionVersion(
        question_id=question.id,
        version_number=number,
        question_text=f"Historical question version {number}",
        question_type="short_answer" if written else "multiple_choice",
        allows_multiple_answers=False,
        explanation=f"Historical explanation {number}",
        review_status="approved",
        publication_status="active",
        submitted_by_id=actor.id,
        reviewed_by_id=actor.id,
        reviewed_at=datetime.now(UTC),
    )
    session.add(version)
    session.flush()
    options = []
    if written:
        session.add(
            TextAnswerKey(
                question_version_id=version.id,
                expected_answer="Original private key",
                max_points=2,
            )
        )
    else:
        for position in (1, 2):
            option = AnswerOption(
                question_version_id=version.id,
                position=position,
                option_text=f"Version {number} option {position}",
                is_correct=position == 1,
            )
            session.add(option)
            options.append(option.id)
    session.commit()
    return version.id, options


def _start(session, learner, cert, category, exam):
    created = PublishedExamService(session).create_exam(
        learner_id=learner.id,
        certification_id=cert.id,
        category_id=category.id,
        practice_exam_id=exam.id,
        question_count=1,
    )
    attempt = session.get(ExamAttempt, created.attempt_id)
    assert attempt is not None
    return attempt


@pytest.mark.parametrize("answered", [True, False])
def test_results_review_keeps_pinned_question_without_grade(postgres_session, answered):
    session = postgres_session
    learner, cert, category, exam, question = _catalog(session, "deferred")
    version_id, options = _version(session, question, learner, 1)
    attempt = _start(session, learner, cert, category, exam)
    service = ExamAttemptService(session)
    if answered:
        service.submit_question(
            attempt, version_id, selected_option_ids=[options[0]], text_response=None
        )
    service.final_submit(attempt)
    grade = session.exec(
        select(ExamQuestionGrade).where(ExamQuestionGrade.attempt_id == attempt.id)
    ).one()
    # Simulate an incomplete historical grading record, not a new grade.
    session.delete(grade)
    session.commit()
    result = service.results_payload(attempt)
    assert result["questions"] == []
    assert result["question_count"] == 1
    preview = result["review_questions"][0]
    assert preview.question_version_id == version_id
    assert preview.position == 1
    assert preview.status == ("unavailable" if answered else "unanswered")
    assert preview.preview == "Historical question version 1"
    assert preview == completed_review_payload(session, attempt).questions[0]
    assert "Historical explanation" not in preview.model_dump_json()
    assert (
        session.exec(
            select(ExamQuestionGrade).where(ExamQuestionGrade.attempt_id == attempt.id)
        ).first()
        is None
    )


@pytest.mark.parametrize("mode", ["immediate", "deferred"])
def test_retake_keeps_original_title_score_and_pinned_version(postgres_session, mode):
    session = postgres_session
    learner, cert, category, exam, question = _catalog(session, mode)
    old_id, old_options = _version(session, question, learner, 1)
    first = _start(session, learner, cert, category, exam)
    first_id = first.id
    assert first.exam_name_snapshot == "Original exam title"
    assert first.certification_name_snapshot == "Original certification"

    # Edit while the learner is still working. The original attempt must
    # retain its creation-time identity, threshold, and pinned version.
    exam.name = "Renamed exam title"
    cert.name = "Renamed certification"
    cert.passing_threshold_pct = 100
    old_version = session.get(QuestionVersion, old_id)
    old_version.publication_status = "retired"
    session.add_all([exam, cert, old_version])
    session.flush()
    new_id, new_options = _version(session, question, learner, 2)

    service = ExamAttemptService(session)
    service.submit_question(
        first, old_id, selected_option_ids=[old_options[0]], text_response=None
    )
    service.final_submit(first)
    before = service.results_payload(first)
    assert before["exam_name"] == "Original exam title"
    assert before["passing_score_percent"] == 50
    assert before["score_percent"] == 100
    assert before["passed"] is True

    retake = _start(session, learner, cert, category, exam)
    retake_id = retake.id
    service.submit_question(
        retake, new_id, selected_option_ids=[new_options[1]], text_response=None
    )
    service.final_submit(retake)
    assert retake.exam_name_snapshot == "Renamed exam title"

    exam.status = "unpublished"
    exam.name = "Latest unpublished name"
    category.is_published = False
    cert.is_published = False
    session.add_all([exam, category, cert])
    session.commit()
    session.expire_all()

    history = list_completed_exams(session, learner.id)
    assert [item.attempt_id for item in history] == [retake_id, first_id]
    assert [item.name for item in history] == [
        "Renamed exam title",
        "Original exam title",
    ]
    assert [item.certification_name for item in history] == [
        "Renamed certification",
        "Original certification",
    ]
    assert [item.score_percent for item in history] == [0, 100]
    assert [item.passed for item in history] == [False, True]
    assert service.results_payload(first) == before
    assert service.results_payload(retake)["exam_name"] == "Renamed exam title"
    assert service.results_payload(retake)["passing_score_percent"] == 100

    preview = completed_review_payload(session, first)
    assert preview.questions[0].question_version_id == old_id
    detail = ExamQuestionReviewService(session).read(
        learner_id=learner.id, attempt_id=first_id, question_version_id=old_id
    )
    assert detail.question_text == "Historical question version 1"
    assert detail.explanation == "Historical explanation 1"
    assert detail.correct_option_ids == [old_options[0]]
    assert detail.submitted_response.selected_option_ids == [old_options[0]]
    assert detail.question_status == "correct"
    for foreign_attempt, version in ((first_id, new_id), (retake_id, old_id)):
        with pytest.raises(ExamAttemptNotFoundError):
            ExamQuestionReviewService(session).read(
                learner_id=learner.id,
                attempt_id=foreign_attempt,
                question_version_id=version,
            )
    assert len(session.exec(select(ExamResult)).all()) == 2
    assert len(session.exec(select(ExamAttemptQuestion)).all()) == 2
    with pytest.raises(PracticeExamUnavailableError):
        _start(session, learner, cert, category, exam)


def test_real_manual_grade_updates_same_history_entry(postgres_session):
    session = postgres_session
    learner, cert, category, exam, question = _catalog(session, "deferred")
    version_id, _ = _version(session, question, learner, 1, written=True)
    actor = User(email=f"grader-{uuid4().hex}@example.com", role="administrator")
    session.add(actor)
    session.commit()
    attempt = _start(session, learner, cert, category, exam)
    attempt_id = attempt.id
    service = ExamAttemptService(session)
    service.submit_question(
        attempt, version_id, selected_option_ids=None, text_response="Learner response"
    )
    service.final_submit(attempt)
    before = list_completed_exams(session, learner.id)
    assert len(before) == 1
    assert before[0].result_status == "pending_manual_grading"
    assert before[0].score_percent is None
    assert before[0].passed is None
    assert service.results_payload(attempt)["grading_complete"] is False

    exam.name = "Changed title"
    exam.status = "unpublished"
    session.add(exam)
    session.commit()
    submit_final_grade(
        session,
        actor=actor,
        attempt_id=attempt_id,
        question_version_id=version_id,
        score=1,
        feedback="Recorded human grade",
    )
    after = list_completed_exams(session, learner.id)
    assert len(after) == 1
    assert after[0].attempt_id == before[0].attempt_id == attempt_id
    assert after[0].submitted_at == before[0].submitted_at
    assert after[0].name == before[0].name == "Original exam title"
    assert after[0].result_status == "finalized"
    assert after[0].score_percent == 50
    assert after[0].passed is True
    result = service.results_payload(attempt)
    assert result["grading_complete"] is True
    assert result["score_percent"] == after[0].score_percent
    assert result["passed"] == after[0].passed
    assert len(session.exec(select(ExamResult)).all()) == 1
