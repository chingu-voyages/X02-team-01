"""History query integration tests on disposable local PostgreSQL only."""

import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlmodel import Session, SQLModel

from app.db.session import engine
from app.models import (
    Category,
    Certification,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    ExamResult,
    PracticeExam,
    Question,
    QuestionVersion,
    User,
)
from app.repositories.exam_history_repository import list_completed_exams


@pytest.fixture
def postgres_session():
    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("PostgreSQL integration tests are opt-in")
    if engine.url.get_backend_name() != "postgresql":
        pytest.fail("PostgreSQL integration tests require PostgreSQL")
    if engine.url.host not in ("localhost", "127.0.0.1", None):
        pytest.fail("Refusing integration tests on a remote PostgreSQL host")

    schema = f"jhep199_{uuid4().hex[:12]}"
    with engine.connect() as connection:
        outer = connection.begin()
        try:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
            scoped = connection.execution_options(schema_translate_map={None: schema})
            SQLModel.metadata.create_all(scoped)
            with Session(
                bind=scoped, join_transaction_mode="create_savepoint"
            ) as session:
                yield session
        finally:
            outer.rollback()


def test_completed_history_is_owner_scoped_distinct_and_newest_first(postgres_session):
    session = postgres_session
    owner = User(email=f"{uuid4().hex}@example.com")
    other = User(email=f"{uuid4().hex}@example.com", role="administrator")
    cert = Certification(name="Computer Science", code=uuid4().hex, is_published=False)
    session.add_all([owner, other, cert])
    session.flush()
    category = Category(certification_id=cert.id, name="Algorithms")
    session.add(category)
    session.flush()
    exam = PracticeExam(
        certification_id=cert.id,
        category_id=category.id,
        name="Algorithms Exam",
        question_count=2,
        status="unpublished",
    )
    session.add(exam)
    session.flush()
    now = datetime.now(UTC)

    def attempt(user, submitted_at, *, active=False, legacy=False):
        row = ExamAttempt(
            user_id=user.id,
            certification_id=cert.id,
            practice_exam_id=None if legacy else exam.id,
            status="in_progress" if active else "submitted",
            question_count=2,
            passing_threshold_pct=50,
            submitted_at=submitted_at,
            started_at=now - timedelta(days=3),
        )
        session.add(row)
        session.flush()
        return row

    def result(row, earned, possible, passed):
        grade = ExamResult(
            attempt_id=row.id,
            points_earned=earned,
            points_possible=possible,
            score_pct=earned * 100 / possible if possible else 0,
            threshold_pct=50,
            passed=passed,
        )
        session.add(grade)
        session.flush()
        return grade

    first = attempt(owner, now - timedelta(days=2))
    result(first, 0, 2, False)
    retake = attempt(owner, now - timedelta(days=1))
    result(retake, 2, 2, True)
    pending = attempt(owner, now)
    pending_result = result(pending, 1, 1, True)
    unassessed = attempt(owner, now - timedelta(days=3), legacy=True)
    result(unassessed, 0, 0, None)
    unavailable = attempt(owner, None, legacy=True)
    attempt(owner, None, active=True)
    foreign = attempt(other, now + timedelta(seconds=1))
    result(foreign, 2, 2, True)

    question = Question(
        certification_id=cert.id, difficulty="easy", created_by_id=owner.id
    )
    session.add(question)
    session.flush()
    version = QuestionVersion(
        question_id=question.id,
        version_number=1,
        question_text="Private written question",
        question_type="short_answer",
        allows_multiple_answers=False,
        review_status="approved",
        publication_status="retired",
        submitted_by_id=owner.id,
        reviewed_by_id=owner.id,
        reviewed_at=now,
    )
    session.add(version)
    session.flush()
    pending_grade = ExamQuestionGrade(
        attempt_id=pending.id,
        question_id=question.id,
        question_version_id=version.id,
        outcome="ungraded",
    )
    session.add_all(
        [
            ExamAttemptQuestion(
                attempt_id=pending.id,
                question_id=question.id,
                question_version_id=version.id,
                position=1,
            ),
            pending_grade,
            ExamResponse(
                attempt_id=pending.id,
                question_id=question.id,
                question_version_id=version.id,
                position=1,
                text_response="Private written response",
                is_submitted=True,
            ),
        ]
    )
    session.commit()
    session.expire_all()

    history = list_completed_exams(session, owner.id)
    assert [row.attempt_id for row in history] == [
        pending.id,
        retake.id,
        first.id,
        unassessed.id,
        unavailable.id,
    ]
    assert [row.result_status for row in history] == [
        "pending_manual_grading",
        "finalized",
        "finalized",
        "not_assessed",
        "unavailable",
    ]
    assert [row.score_percent for row in history] == [None, 100.0, 0.0, None, None]
    assert [row.passed for row in history] == [None, True, False, None, None]
    assert [row.name for row in history[:3]] == [exam.name] * 3
    assert history[3].practice_exam_id is None
    assert history[3].name is None
    assert history[4].submitted_at is None
    assert "Private written" not in history[0].model_dump_json()
    assert [row.attempt_id for row in list_completed_exams(session, other.id)] == [
        foreign.id
    ]
    assert list_completed_exams(session, uuid4()) == []

    # SQLAlchemy expires ORM attributes on commit/expire_all. Read every
    # persisted field explicitly instead of dumping an unloaded instance.
    session.refresh(pending_result)
    before = {name: getattr(pending_result, name) for name in ExamResult.model_fields}
    assert list_completed_exams(session, owner.id) == history
    session.refresh(pending_result)
    after = {name: getattr(pending_result, name) for name in ExamResult.model_fields}
    assert before == after

    # Simulate persisted grade/result updates from the existing manual grading flow.
    pending_grade.outcome = "manually_graded"
    pending_grade.graded_by_id = other.id
    pending_grade.max_points = 1
    pending_grade.points_earned = 0
    pending_result.points_possible = 2
    pending_result.score_pct = 50
    pending_result.passed = True
    session.add_all([pending_grade, pending_result])
    session.commit()
    updated = list_completed_exams(session, owner.id)
    assert updated[0].attempt_id == pending.id
    assert updated[0].result_status == "finalized"
    assert updated[0].score_percent == 50.0
    assert updated[0].passed is True
    assert updated[1:] == history[1:]


@pytest.mark.parametrize("attempt_count", [1, 25, 100])
def test_learner_listing_query_counts_are_constant(postgres_session, attempt_count):
    from sqlalchemy import event

    from app.repositories.unfinished_exam_repository import (
        list_unfinished_exams,
    )

    session = postgres_session

    learner = User(email=f"{uuid4().hex}@example.test")
    cert = Certification(
        name="Performance regression",
        code=uuid4().hex,
        passing_threshold_pct=70,
        is_published=True,
    )
    session.add_all([learner, cert])
    session.flush()

    learner_id = learner.id
    certification_id = cert.id

    for _ in range(attempt_count):
        active = ExamAttempt(
            user_id=learner_id,
            certification_id=certification_id,
            question_count=1,
            status="in_progress",
        )
        completed = ExamAttempt(
            user_id=learner_id,
            certification_id=certification_id,
            question_count=1,
            status="submitted",
            submitted_at=datetime.now(UTC),
            passing_threshold_pct=70,
        )
        session.add_all([active, completed])
        session.flush()

        session.add(
            ExamResult(
                attempt_id=completed.id,
                points_earned=1,
                points_possible=1,
                score_pct=100,
                threshold_pct=70,
                passed=True,
            )
        )

    session.flush()

    connection = session.connection()
    statements = []

    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    event.listen(connection, "before_cursor_execute", capture)
    try:
        unfinished = list_unfinished_exams(session, learner_id)
        unfinished_queries = len(statements)

        statements.clear()

        history = list_completed_exams(session, learner_id)
        history_queries = len(statements)
    finally:
        event.remove(connection, "before_cursor_execute", capture)

    print(
        f"\n{attempt_count} attempts per listing: "
        f"unfinished={unfinished_queries}, history={history_queries}"
    )

    assert len(unfinished) == attempt_count
    assert len(history) == attempt_count

    assert unfinished_queries == 1
    assert history_queries == 1

    assert all(item.submitted_count == 0 for item in unfinished)
    assert all(item.result_status == "finalized" for item in history)
    assert all(item.score_percent == 100 for item in history)
    assert all(item.passed is True for item in history)

    assert len({item.attempt_id for item in unfinished}) == attempt_count
    assert len({item.attempt_id for item in history}) == attempt_count
