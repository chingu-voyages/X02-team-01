"""JHEP-248: concurrent published exam generation and atomic persistence."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from sqlalchemy import event, text
from sqlmodel import Session, select
from test_admin_practice_exams_api import (
    _eligible_question,
    _scope,
    _user,
)
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import ExamAttempt, ExamAttemptQuestion
from app.schemas.admin_practice_exam import PracticeExamCreate
from app.services.admin_practice_exam_service import (
    create_practice_exam,
    set_practice_exam_publication,
)
from app.services.exam_service import AttemptInProgressError
from app.services.published_exam_service import PublishedExamService


@pytest.fixture
def published_scope(isolated_engine):
    db = isolated_engine

    with Session(db) as session:
        admin = _user(session)
        cert, category = _scope(session)

        for _ in range(10):
            _eligible_question(session, cert, category, admin)

        created = create_practice_exam(
            session,
            PracticeExamCreate(
                certification_id=cert.id,
                category_id=category.id,
                name="Concurrent generation exam",
                question_count=5,
            ),
        )

        published = set_practice_exam_publication(
            session,
            created.id,
            is_published=True,
            expected_configuration_token=created.configuration_token,
        )

        assert published.status == "published"
        assert published.readiness.ready

        return {
            "certification_id": cert.id,
            "category_id": category.id,
            "practice_exam_id": published.id,
            "question_count": 5,
        }


@pytest.mark.parametrize(
    ("learner_count", "request_count"),
    [(1, 8), (8, 8), (24, 24)],
)
def test_concurrent_exam_generation_preserves_attempt_integrity(
    isolated_engine,
    published_scope,
    learner_count,
    request_count,
):
    db = isolated_engine

    with Session(db) as session:
        learner_ids = [_user(session, "learner").id for _ in range(learner_count)]

    barrier = Barrier(8, timeout=15)

    def start_exam(index):
        learner_id = learner_ids[index % learner_count]

        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '15s'"))
            session.execute(text("SET LOCAL lock_timeout = '10s'"))

            barrier.wait()

            try:
                created = PublishedExamService(session).create_exam(
                    learner_id=learner_id,
                    **published_scope,
                )
                return "created", learner_id, created.attempt_id

            except AttemptInProgressError as exc:
                assert not session.in_transaction()
                return "duplicate", learner_id, exc.existing_attempt_id

    with ThreadPoolExecutor(max_workers=8) as executor:
        outcomes = list(executor.map(start_exam, range(request_count)))

    successes = [row for row in outcomes if row[0] == "created"]
    conflicts = [row for row in outcomes if row[0] == "duplicate"]

    assert len(successes) == learner_count
    assert len(conflicts) == request_count - learner_count

    created_by_learner = {
        learner_id: attempt_id for _, learner_id, attempt_id in successes
    }

    for _, learner_id, attempt_id in conflicts:
        assert attempt_id == created_by_learner[learner_id]

    with Session(db) as session:
        attempts = session.exec(select(ExamAttempt)).all()
        pins = session.exec(select(ExamAttemptQuestion)).all()

        assert len(attempts) == learner_count
        assert len(pins) == learner_count * 5

        for attempt in attempts:
            assert attempt.status == "in_progress"
            assert attempt.question_count == 5
            assert attempt.id == created_by_learner[attempt.user_id]

            assert attempt.practice_exam_id == published_scope["practice_exam_id"]

            assigned = [pin for pin in pins if pin.attempt_id == attempt.id]

            assert len(assigned) == 5
            assert len({pin.question_id for pin in assigned}) == 5
            assert len({pin.question_version_id for pin in assigned}) == 5

            assert sorted(pin.position for pin in assigned) == [1, 2, 3, 4, 5]

    assert db.pool.checkedout() == 0

    print(
        f"\nRequests={request_count}, "
        f"learners={learner_count}, "
        f"created={len(successes)}, "
        f"conflicts={len(conflicts)}, "
        f"pinned questions={len(pins)}"
    )


def test_interrupted_exam_generation_is_atomic_and_retryable(
    isolated_engine,
    published_scope,
):
    db = isolated_engine

    with Session(db) as session:
        learner_id = _user(session, "learner").id

    def interrupt_commit(session):
        session.flush()
        raise RuntimeError("Simulated generation failure")

    with Session(db) as session:
        event.listen(
            session,
            "before_commit",
            interrupt_commit,
            once=True,
        )

        with pytest.raises(
            RuntimeError,
            match="Simulated generation failure",
        ):
            PublishedExamService(session).create_exam(
                learner_id=learner_id,
                **published_scope,
            )

        assert not session.in_transaction()

    with Session(db) as session:
        assert session.exec(select(ExamAttempt)).all() == []
        assert session.exec(select(ExamAttemptQuestion)).all() == []

        created = PublishedExamService(session).create_exam(
            learner_id=learner_id,
            **published_scope,
        )

        attempts = session.exec(select(ExamAttempt)).all()
        pins = session.exec(select(ExamAttemptQuestion)).all()

        assert len(attempts) == 1
        assert attempts[0].id == created.attempt_id
        assert len(pins) == 5

        assert all(pin.attempt_id == created.attempt_id for pin in pins)

    assert db.pool.checkedout() == 0
