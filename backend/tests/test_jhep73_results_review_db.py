"""JHEP-73: real authenticated results -> review -> results HTTP regression.

Use only disposable local PostgreSQL (RUN_DB_INTEGRATION=1). Each test creates
its own schema in an outer transaction, which is rolled back even on failure.
Only the session dependency is overridden; token, ownership, routing, scoring
and historical review use the application's actual implementations.
"""

import os
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlmodel import Session, SQLModel, select

from app.api.v1.router import api_router
from app.core.security import create_access_token, create_access_token_for_learner
from app.db.session import engine, get_session
from app.models import (
    AnswerOption,
    Certification,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    ExamResult,
    Question,
    QuestionVersion,
    User,
)
from app.services.exam_attempt_service import ExamAttemptService
from app.services.exam_service import ExamService


@pytest.fixture
def postgres_session():
    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("PostgreSQL integration tests are opt-in")
    if engine.url.get_backend_name() != "postgresql":
        pytest.fail("PostgreSQL integration tests require PostgreSQL")
    if engine.url.host not in ("localhost", "127.0.0.1", "::1"):
        pytest.fail("Refusing integration tests outside local PostgreSQL")

    schema = f"jhep73_review_{uuid4().hex[:12]}"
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


class _FixedSelector:
    def __init__(self, questions):
        self.questions = questions

    def select_random_eligible(self, certification_id, question_count):
        return [
            SimpleNamespace(question_id=q.question_id, question_version_id=q.version_id)
            for q in self.questions[:question_count]
        ]


def _user(session, *, role="learner"):
    enrolled_at = (
        datetime.now(UTC) - timedelta(minutes=1) if role == "administrator" else None
    )
    user = User(
        email=f"review73-{uuid4().hex}@example.test",
        role=role,
        is_verified=True,
        mfa_enrolled_at=enrolled_at,
    )
    session.add(user)
    session.flush()
    return user


class _Bank:
    def __init__(self, session, mode):
        self.session = session
        self.owner = _user(session)
        self.cert = Certification(
            name="JHEP-73 review entry test",
            code=uuid4().hex[:12],
            passing_threshold_pct=50,
            feedback_mode=mode,
        )
        session.add(self.cert)
        session.flush()

    def question(self, label, *, question_type="multiple_choice"):
        question = Question(
            certification_id=self.cert.id,
            difficulty="easy",
            created_by_id=self.owner.id,
        )
        self.session.add(question)
        self.session.flush()
        version = QuestionVersion(
            question_id=question.id,
            version_number=1,
            question_text=f"Original question {label}?",
            question_type=question_type,
            allows_multiple_answers=False,
            explanation=f"Private explanation {label}",
            review_status="approved",
            publication_status="active",
            submitted_by_id=self.owner.id,
            reviewed_by_id=self.owner.id,
            reviewed_at=datetime.now(UTC),
        )
        self.session.add(version)
        self.session.flush()
        options = []
        if question_type == "multiple_choice":
            for position in (1, 2):
                option = AnswerOption(
                    question_version_id=version.id,
                    position=position,
                    option_text=f"Private option {label}-{position}",
                    is_correct=position == 1,
                )
                self.session.add(option)
                options.append(option.id)
        self.session.flush()
        return SimpleNamespace(
            question_id=question.id,
            version_id=version.id,
            options=options,
            preview=version.question_text,
        )

    def attempt(self, questions, *, owner=None):
        selector = _FixedSelector(questions)
        created = ExamService(self.session, selector=selector).create_exam(
            learner_id=(owner or self.owner).id,
            certification_id=self.cert.id,
            question_count=len(questions),
        )
        return self.session.get(ExamAttempt, created.attempt_id)


def _auth(user):
    token = create_access_token_for_learner(
        user,
        mfa_verified_at=datetime.now(UTC) if user.mfa_enrolled_at else None,
    )
    return {"Authorization": f"Bearer {token}"}


@contextmanager
def _client(session):
    app = FastAPI()
    app.include_router(api_router, prefix="/api/v1")
    app.dependency_overrides[get_session] = lambda: session
    with TestClient(app) as client:
        yield client


def _url(attempt_id, destination):
    return f"/api/v1/exams/{attempt_id}/{destination}"


def _snapshot(session):
    session.expire_all()
    return {
        model.__name__: sorted(
            [row.model_dump(mode="json") for row in session.exec(select(model)).all()],
            key=lambda row: row["id"],
        )
        for model in (
            ExamAttempt,
            ExamAttemptQuestion,
            ExamResponse,
            ExamQuestionGrade,
            ExamResult,
        )
    }


def _submit_choice(service, attempt, question, index):
    service.submit_question(
        attempt,
        question.version_id,
        selected_option_ids=[question.options[index]],
        text_response=None,
    )


def _read(client, attempt_id, destination, headers):
    response = client.get(_url(attempt_id, destination), headers=headers)
    assert response.status_code == 200, response.text
    return response


def _assert_review(response, attempt_id, questions, statuses):
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "attempt_id": str(attempt_id),
        "status": "submitted",
        "question_count": len(questions),
        "questions": [
            {
                "question_version_id": str(question.version_id),
                "position": position,
                "preview": question.preview,
                "status": status,
            }
            for position, (question, status) in enumerate(
                zip(questions, statuses, strict=True), start=1
            )
        ],
    }


@pytest.mark.parametrize("mode", ["immediate", "deferred"])
def test_results_review_return_keeps_retake_order_and_persisted_scores(
    postgres_session, mode
):
    session = postgres_session
    bank = _Bank(session, mode)
    alpha = bank.question("A")
    beta = bank.question("B")
    written = bank.question("C", question_type="short_answer")
    service = ExamAttemptService(session)

    first = bank.attempt([beta, alpha])
    _submit_choice(service, first, alpha, 0)
    _submit_choice(service, first, beta, 0)
    service.final_submit(first)

    second = bank.attempt([alpha, written, beta])
    _submit_choice(service, second, alpha, 1)
    service.submit_question(
        second,
        written.version_id,
        selected_option_ids=None,
        text_response="Private historical written response",
    )
    # Leave beta unanswered to exercise saved order independent of responses.
    service.final_submit(second)
    first_id, second_id = first.id, second.id
    assert first_id != second_id
    headers = _auth(bank.owner)

    # Retire one original version and publish a replacement. Review must
    # continue to use the exact version pinned to each attempt.
    original = session.get(QuestionVersion, alpha.version_id)
    original.publication_status = "retired"
    session.add(original)
    session.flush()
    session.add(
        QuestionVersion(
            question_id=alpha.question_id,
            version_number=2,
            question_text="Replacement must never appear in these attempts",
            question_type="multiple_choice",
            allows_multiple_answers=False,
            explanation="Replacement explanation",
            review_status="approved",
            publication_status="active",
            submitted_by_id=bank.owner.id,
            reviewed_by_id=bank.owner.id,
            reviewed_at=datetime.now(UTC),
        )
    )
    session.commit()

    before = _snapshot(session)
    with _client(session) as client:
        first_results = _read(client, first_id, "results", headers).json()
        second_results = _read(client, second_id, "results", headers).json()
        assert first_results["attempt_id"] == str(first_id)
        assert first_results["score_percent"] == 100
        assert first_results["passed"] is True
        assert first_results["grading_complete"] is True
        assert second_results["attempt_id"] == str(second_id)
        assert second_results["score_percent"] == 0
        assert second_results["passed"] is None
        assert second_results["grading_complete"] is False
        assert second_results["pending_manual_grading_count"] == 1
        for attempt_id, results, questions, statuses in (
            (first_id, first_results, [beta, alpha], ["correct", "correct"]),
            (
                second_id,
                second_results,
                [alpha, written, beta],
                ["incorrect", "pending_manual_grading", "unanswered"],
            ),
        ):
            assert [q["question_version_id"] for q in results["questions"]] == [
                str(q.version_id) for q in questions
            ]
            assert all(q["attempt_id"] == str(attempt_id) for q in results["questions"])
            for _ in range(2):
                review = _read(client, attempt_id, "review", headers)
                _assert_review(review, attempt_id, questions, statuses)
                assert _read(client, attempt_id, "results", headers).json() == results
        # UUID case is not a different identity at the API boundary.
        upper = _read(client, str(first_id).upper(), "review", headers)
        _assert_review(upper, first_id, [beta, alpha], ["correct", "correct"])
        uppercase_results = _read(client, str(first_id).upper(), "results", headers)
        assert uppercase_results.json() == first_results
    assert _snapshot(session) == before


@pytest.mark.parametrize("mode", ["immediate", "deferred"])
def test_foreign_missing_and_unfinished_attempts_reveal_no_review_material(
    postgres_session, mode
):
    session = postgres_session
    bank = _Bank(session, mode)
    question = bank.question("security")
    service = ExamAttemptService(session)
    completed = bank.attempt([question])
    _submit_choice(service, completed, question, 0)
    service.final_submit(completed)
    unfinished = bank.attempt([question])
    _submit_choice(service, unfinished, question, 0)
    stranger = _user(session)
    other_attempt = bank.attempt([question], owner=stranger)
    _submit_choice(service, other_attempt, question, 1)
    service.final_submit(other_attempt)
    other_id = other_attempt.id
    contributor = _user(session, role="contributor")
    administrator = _user(session, role="administrator")
    session.commit()
    completed_id, unfinished_id = completed.id, unfinished.id
    unknown_id = uuid4()
    owner_headers = _auth(bank.owner)
    other_headers = [_auth(user) for user in (stranger, contributor, administrator)]
    before = _snapshot(session)

    with _client(session) as client:
        other_results = _read(client, other_id, "results", other_headers[0]).json()
        assert other_results["score_percent"] == 0
        _assert_review(
            _read(client, other_id, "review", other_headers[0]),
            other_id,
            [question],
            ["incorrect"],
        )
        for destination in ("results", "review"):
            _read(client, completed_id, destination, owner_headers)
            absent = client.get(_url(unknown_id, destination), headers=owner_headers)
            assert absent.status_code == 404
            assert absent.json() == {"detail": "Exam attempt not found"}
            foreign = client.get(_url(other_id, destination), headers=owner_headers)
            assert foreign.status_code == 404
            assert foreign.json() == absent.json()
            locked = client.get(_url(unfinished_id, destination), headers=owner_headers)
            assert locked.status_code == 409
            assert locked.json() == {"detail": "Attempt has not been submitted"}
            for headers in other_headers:
                for attempt_id in (completed_id, unfinished_id, unknown_id):
                    denied = client.get(_url(attempt_id, destination), headers=headers)
                    assert denied.status_code == 404, denied.text
                    assert denied.json() == absent.json()
            # An unsuccessful foreign request cannot prevent the owner from
            # returning to their legitimate persisted results/review.
            _read(client, completed_id, destination, owner_headers)
        owner_results = _read(client, completed_id, "results", owner_headers).json()
        assert owner_results["score_percent"] == 100
        _assert_review(
            _read(client, completed_id, "review", owner_headers),
            completed_id,
            [question],
            ["correct"],
        )
        detail_url = _url(unfinished_id, f"review/questions/{question.version_id}")
        denied_detail = client.get(detail_url, headers=owner_headers)
        assert denied_detail.status_code == 409
        assert denied_detail.json() == {
            "detail": "Complete this exam before reviewing its questions."
        }
    assert _snapshot(session) == before


def test_invalid_expired_restricted_and_revoked_tokens_cannot_review(
    postgres_session,
):
    session = postgres_session
    bank = _Bank(session, "deferred")
    question = bank.question("session")
    attempt = bank.attempt([question])
    ExamAttemptService(session).final_submit(attempt)
    attempt_id = attempt.id
    owner_id = str(bank.owner.id)
    stale = _auth(bank.owner)
    before = _snapshot(session)
    tokens = [
        "not-a-jwt",
        create_access_token(owner_id, expires_delta=timedelta(minutes=-5)),
        create_access_token(owner_id, extra_claims={"mfa": "pending"}),
        create_access_token(owner_id, extra_claims={"mfa": "enrollment"}),
        create_access_token(str(uuid4())),
    ]
    rejected_headers = [{}] + [{"Authorization": f"Bearer {t}"} for t in tokens]
    with _client(session) as client:
        for destination in ("results", "review"):
            _read(client, attempt_id, destination, stale)
            for headers in rejected_headers:
                rejected = client.get(_url(attempt_id, destination), headers=headers)
                assert rejected.status_code == 401, rejected.text
                assert set(rejected.json()) == {"detail"}

        # Use an explicitly older signed token and persisted cutoff.
        # No sleeps or clock monkeypatching are required.
        cutoff = datetime.now(UTC) - timedelta(minutes=1)
        stale = {
            "Authorization": "Bearer "
            + create_access_token_for_learner(
                bank.owner, authenticated_at=cutoff - timedelta(minutes=1)
            )
        }
        bank.owner.sessions_invalid_before = cutoff
        session.add(bank.owner)
        session.commit()
        fresh = _auth(bank.owner)
        for destination in ("results", "review"):
            rejected = client.get(_url(attempt_id, destination), headers=stale)
            assert rejected.status_code == 401
            assert "Session invalidated" in rejected.json()["detail"]
            _read(client, attempt_id, destination, fresh)
    assert _snapshot(session) == before
