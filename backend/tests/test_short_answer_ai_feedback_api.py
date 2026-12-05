"""JHEP-222: read-only access, visibility, and persisted-result integrity."""

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import Session, select
from test_short_answer_ai_worker import envelope, run, seed, start_at
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.core.security import create_access_token
from app.db.session import get_session
from app.main import app
from app.models import (
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    QuestionVersion,
    ShortAnswerAiDispatch,
    ShortAnswerAiEvaluation,
    TextAnswerKey,
    User,
)
from app.services.ai_grading.feedback import read_feedback
from app.services.ai_grading.provider import OpenAIProvider


def test_deferred_gate_never_reads_evaluation_or_answer_key():
    attempt = SimpleNamespace(
        id=uuid4(), status="in_progress", feedback_mode="deferred"
    )
    pinned = SimpleNamespace(
        attempt_id=attempt.id, question_version_id=uuid4(), question_id=uuid4()
    )
    version = SimpleNamespace(
        question_id=pinned.question_id, question_type="short_answer"
    )
    session = Mock()
    session.get.return_value = version
    result = read_feedback(session, attempt=attempt, pinned=pinned)
    assert result.model_dump(exclude_none=True) == {
        "state": "deferred",
        "label": "AI-Assisted · Provisional",
    }
    session.get.assert_called_once_with(QuestionVersion, pinned.question_version_id)
    session.exec.assert_not_called()
    session.execute.assert_not_called()


def test_read_only_routes_registered():
    paths = app.openapi()["paths"]
    for path in (
        "/api/v1/exams/{attempt_id}/responses/{question_id}/ai-feedback",
        "/api/v1/admin/grading/responses/{attempt_id}/{question_version_id}/ai-feedback",
    ):
        assert set(paths[path]) == {"get"}


@pytest.fixture
def api(isolated_engine, monkeypatch):
    monkeypatch.setenv("AI_SHORT_ANSWER_ENABLED", "true")
    monkeypatch.setenv("AI_SHORT_ANSWER_START_AT", start_at().isoformat())

    def db_session():
        with Session(isolated_engine) as session:
            yield session

    # Authenticate with real signed tokens and live DB users. Only substitute
    # the session dependency, using the worker's disposable PostgreSQL schema.
    old = app.dependency_overrides.copy()
    app.dependency_overrides[get_session] = db_session
    try:
        with TestClient(app) as client:
            yield client, isolated_engine
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(old)


def auth(user_id):
    return {"Authorization": f"Bearer {create_access_token(str(user_id))}"}


def learner_url(attempt, question):
    return f"/api/v1/exams/{attempt}/responses/{question}/ai-feedback"


def reviewer_url(attempt, version):
    return f"/api/v1/admin/grading/responses/{attempt}/{version}/ai-feedback"


def add_user(db, role="learner", allowed=False):
    with Session(db) as session:
        user = User(
            email=f"feedback-{uuid4().hex}@example.test",
            role=role,
            grade_short_answers=allowed,
            grade_essays=not allowed,
        )
        session.add(user)
        session.commit()
        return user.id


def ready(db, **kwargs):
    ids = seed(db, **kwargs)
    assert run(db, lambda _: httpx.Response(200, json=envelope())) == "ready"
    return ids


def forbid_provider(*_args, **_kwargs):
    pytest.fail("A feedback GET invoked the AI provider")


def test_learner_read_only_allowlist_and_both_address_keys(api, monkeypatch):
    client, db = api
    attempt, version, learner = ready(db)
    monkeypatch.setattr(OpenAIProvider, "evaluate", forbid_provider)
    with Session(db) as session:
        pin = (
            session.exec(
                select(ExamAttemptQuestion).where(
                    ExamAttemptQuestion.attempt_id == attempt
                )
            )
            .one()
            .id
        )
    for key in (pin, version):
        for _ in range(2):
            result = client.get(learner_url(attempt, key), headers=auth(learner))
            assert result.status_code == 200
            assert result.headers["Cache-Control"] == "private, no-store"
            assert result.json() == {
                "state": "ready",
                "label": "AI-Assisted · Provisional",
                "improvements": "Mention confidentiality.",
            }
    with Session(db) as session:
        assert len(session.exec(select(ShortAnswerAiDispatch)).all()) == 1
        assert session.exec(select(ExamQuestionGrade)).all() == []


def test_foreign_missing_and_unpinned_are_indistinguishable(api):
    client, db = api
    attempt, version, learner = ready(db)
    foreign = add_user(db)
    assert client.get(learner_url(attempt, version)).status_code == 401
    results = [
        client.get(learner_url(attempt, version), headers=auth(foreign)),
        client.get(learner_url(uuid4(), version), headers=auth(learner)),
        client.get(learner_url(attempt, uuid4()), headers=auth(learner)),
    ]
    assert all(r.status_code == 404 for r in results)
    assert all(r.json() == results[0].json() for r in results)


def test_deferred_even_if_result_exists_then_release_after_completion(api):
    client, db = api
    attempt, version, learner = ready(db)
    reviewer = add_user(db, "contributor", True)
    # Adversarial fixture: a ready evaluation exists while feedback is deferred.
    with Session(db) as session:
        row = session.get(ExamAttempt, attempt)
        row.feedback_mode = "deferred"
        session.add(row)
        session.commit()
    routes = [
        (learner_url(attempt, version), learner),
        (reviewer_url(attempt, version), reviewer),
    ]
    for url, actor in routes:
        result = client.get(url, headers=auth(actor))
        assert result.status_code == 200
        assert result.json() == {
            "state": "deferred",
            "label": "AI-Assisted · Provisional",
        }
    with Session(db) as session:
        row = session.get(ExamAttempt, attempt)
        row.status = "submitted"
        row.submitted_at = datetime.now(UTC)
        session.add(row)
        session.commit()
    for url, actor in routes:
        result = client.get(url, headers=auth(actor))
        assert result.status_code == 200
        assert result.json()["state"] == "ready"


def test_reviewer_permissions_and_immediate_revocation(api):
    client, db = api
    attempt, version, learner = ready(db)
    reviewer = add_user(db, "contributor", True)
    essay_only = add_user(db, "contributor", False)
    url = reviewer_url(attempt, version)
    assert client.get(url, headers=auth(learner)).status_code == 403
    assert client.get(url, headers=auth(essay_only)).status_code == 403
    headers = auth(reviewer)
    result = client.get(url, headers=headers)
    assert result.status_code == 200
    assert result.json() == {
        "state": "ready",
        "label": "AI-Assisted · Provisional",
        "improvements": "Mention confidentiality.",
    }
    with Session(db) as session:
        row = session.get(User, reviewer)
        row.grade_short_answers = False
        session.add(row)
        session.commit()
    assert client.get(url, headers=headers).status_code == 403


@pytest.mark.parametrize("question_type", ["essay", "multiple_choice"])
def test_non_short_answers_have_no_feedback_endpoint(api, question_type):
    client, db = api
    attempt, version, learner = seed(db, question_type=question_type)
    reviewer = add_user(db, "contributor", True)
    assert (
        client.get(learner_url(attempt, version), headers=auth(learner)).status_code
        == 404
    )
    assert (
        client.get(reviewer_url(attempt, version), headers=auth(reviewer)).status_code
        == 404
    )


@pytest.mark.parametrize(
    ("kwargs", "expected"),
    [
        ({"submitted": False}, "not_submitted"),
        ({}, "pending"),
        ({"submitted_at": datetime(2000, 1, 1, tzinfo=UTC)}, "unavailable"),
        ({"human_graded": True}, "unavailable"),
    ],
)
def test_initial_states(api, kwargs, expected):
    client, db = api
    attempt, version, learner = seed(db, **kwargs)
    result = client.get(learner_url(attempt, version), headers=auth(learner))
    assert result.status_code == 200
    assert set(result.json()) == {"state", "label"}
    assert result.json()["state"] == expected


def test_disabled_and_skipped_states(api, monkeypatch):
    client, db = api
    attempt, version, learner = seed(db, answer="Contact alice@example.test")
    assert run(db) == "skipped"
    url = learner_url(attempt, version)
    assert client.get(url, headers=auth(learner)).json()["state"] == "unavailable"
    attempt, version, learner = seed(db)
    monkeypatch.setenv("AI_SHORT_ANSWER_ENABLED", "false")
    assert (
        client.get(learner_url(attempt, version), headers=auth(learner)).json()["state"]
        == "unavailable"
    )


def test_worker_commit_during_feedback_read_is_not_a_terminal_skip(api):
    client, db = api
    attempt, version, learner = seed(db)
    url = learner_url(attempt, version)
    interleaved = False
    provider_calls = []

    def provider(request):
        provider_calls.append(request)
        return httpx.Response(200, json=envelope())

    def commit_after_evaluation_read(
        _connection, _cursor, statement, _parameters, _context, _executemany
    ):
        nonlocal interleaved
        if (
            not interleaved
            and statement.lstrip().upper().startswith("SELECT")
            and "short_answer_ai_evaluations" in statement
        ):
            # The SELECT has already taken its snapshot. Commit on a separate
            # worker connection before the API consumes that snapshot.
            interleaved = True
            assert run(db, provider) == "ready"

    event.listen(db, "after_cursor_execute", commit_after_evaluation_read)
    try:
        result = client.get(url, headers=auth(learner))
    finally:
        event.remove(db, "after_cursor_execute", commit_after_evaluation_read)

    assert interleaved
    assert result.status_code == 200
    assert result.json() == {
        "state": "pending",
        "label": "AI-Assisted · Provisional",
    }
    assert client.get(url, headers=auth(learner)).json() == {
        "state": "ready",
        "label": "AI-Assisted · Provisional",
        "improvements": "Mention confidentiality.",
    }
    assert len(provider_calls) == 1
    with Session(db) as session:
        assert len(session.exec(select(ShortAnswerAiDispatch)).all()) == 1
        assert session.exec(select(ExamQuestionGrade)).all() == []


def test_processing_and_failure_states(api):
    client, db = api
    attempt, version, learner = seed(db)
    url = learner_url(attempt, version)

    def provider(_request):
        result = client.get(url, headers=auth(learner))
        assert result.json() == {
            "state": "processing",
            "label": "AI-Assisted · Provisional",
        }
        return httpx.Response(429)

    assert run(db, provider) == "unavailable"
    assert client.get(url, headers=auth(learner)).json() == {
        "state": "unavailable",
        "label": "AI-Assisted · Provisional",
    }


def test_stale_processing_falls_back_without_retry(api):
    client, db = api
    attempt, version, learner = seed(db)

    def interrupted(_request):
        raise RuntimeError("synthetic interruption")

    with pytest.raises(RuntimeError):
        run(db, interrupted)
    with Session(db) as session:
        row = session.get(ShortAnswerAiEvaluation, (attempt, version))
        row.claimed_at = datetime.now(UTC) - timedelta(minutes=3)
        session.add(row)
        session.commit()
    result = client.get(learner_url(attempt, version), headers=auth(learner))
    assert result.json()["state"] == "unavailable"
    with Session(db) as session:
        assert (
            session.get(ShortAnswerAiEvaluation, (attempt, version)).status
            == "processing"
        )
        assert len(session.exec(select(ShortAnswerAiDispatch)).all()) == 1


@pytest.mark.parametrize("change", ["answer", "rubric", "feedback", "score"])
def test_invalid_or_stale_ready_result_is_not_disclosed(api, change):
    client, db = api
    attempt, version, learner = ready(db)
    with Session(db) as session:
        row = session.get(ShortAnswerAiEvaluation, (attempt, version))
        if change == "answer":
            row = session.exec(
                select(ExamResponse).where(ExamResponse.attempt_id == attempt)
            ).one()
            row.text_response = "Changed answer."
        elif change == "rubric":
            row = session.exec(
                select(TextAnswerKey).where(
                    TextAnswerKey.question_version_id == version
                )
            ).one()
            row.expected_answer = "Changed model answer."
        elif change == "feedback":
            row.strengths = "<script>bad</script>"
        else:
            row.provisional_score = 2
        session.add(row)
        session.commit()
    result = client.get(learner_url(attempt, version), headers=auth(learner))
    assert result.status_code == 200
    assert result.json() == {
        "state": "unavailable",
        "label": "AI-Assisted · Provisional",
    }


def test_administrator_mfa_gate_remains_required(api):
    client, db = api
    attempt, version, _ = ready(db)
    admin = add_user(db, "administrator")
    url = reviewer_url(attempt, version)
    assert client.get(url, headers=auth(admin)).status_code == 403
    now = datetime.now(UTC)
    with Session(db) as session:
        user = session.get(User, admin)
        user.mfa_enrolled_at = now - timedelta(days=1)
        session.add(user)
        session.commit()
    assert client.get(url, headers=auth(admin)).status_code == 401
    token = create_access_token(
        str(admin), extra_claims={"mfa_verified_at": now.timestamp()}
    )
    result = client.get(url, headers={"Authorization": f"Bearer {token}"})
    assert result.status_code == 200
    assert result.json() == {
        "state": "ready",
        "label": "AI-Assisted · Provisional",
        "provisional_score": 1,
        "max_points": 2,
        "strengths": "Identifies transit protection.",
        "improvements": "Mention confidentiality.",
        "criteria": [{"position": 1, "awarded_points": 1, "max_points": 2}],
    }
    # Demotion must take effect even with an existing administrator token.
    with Session(db) as session:
        user = session.get(User, admin)
        user.role = "contributor"
        user.grade_short_answers = True
        session.add(user)
        session.commit()
    result = client.get(url, headers={"Authorization": f"Bearer {token}"})
    assert result.status_code == 200
    assert result.json() == {
        "state": "ready",
        "label": "AI-Assisted · Provisional",
        "improvements": "Mention confidentiality.",
    }


def _add_pending_queue_grade(db, attempt_id, version_id):
    with Session(db) as session:
        version = session.get(QuestionVersion, version_id)
        session.add(
            ExamQuestionGrade(
                attempt_id=attempt_id,
                question_id=version.question_id,
                question_version_id=version_id,
                outcome="ungraded",
                points_earned=0,
                max_points=2,
            )
        )
        session.commit()


def _queue_admin_headers(db):
    admin = add_user(db, "administrator")
    now = datetime.now(UTC)
    with Session(db) as session:
        user = session.get(User, admin)
        user.mfa_enrolled_at = now - timedelta(days=1)
        session.add(user)
        session.commit()
    token = create_access_token(
        str(admin), extra_claims={"mfa_verified_at": now.timestamp()}
    )
    return admin, {"Authorization": f"Bearer {token}"}


@pytest.mark.parametrize("score", [0, 1])
def test_queue_ai_summary_preserves_permissions_and_read_only_behavior(
    api, monkeypatch, score
):
    client, db = api
    attempt, version, learner = seed(db, attempt_status="submitted")
    payload = envelope()
    output = payload["output"][0]["content"][0]
    feedback = json.loads(output["text"])
    feedback["points"] = [score]
    output["text"] = json.dumps(feedback)
    assert run(db, lambda _: httpx.Response(200, json=payload)) == "ready"
    _add_pending_queue_grade(db, attempt, version)
    admin, admin_headers = _queue_admin_headers(db)
    contributor = add_user(db, "contributor", True)
    denied = add_user(db, "contributor", False)
    monkeypatch.setattr(OpenAIProvider, "evaluate", forbid_provider)
    url = "/api/v1/admin/grading/pending"

    def item(headers):
        result = client.get(url, headers=headers)
        assert result.status_code == 200, result.text
        assert result.headers["Cache-Control"] == "private, no-store"
        assert result.json()["count"] == 1
        row = result.json()["items"][0]
        assert row["ai_feedback_state"] == "ready"
        private_fields = {"criteria", "strengths", "improvements", "input_digest"}
        assert private_fields.isdisjoint(row)
        return row

    assert item(admin_headers)["ai_suggested_score"] == score
    assert item(auth(contributor))["ai_suggested_score"] is None
    assert client.get(url, headers=auth(denied)).json()["items"] == []
    assert client.get(url, headers=auth(learner)).status_code == 403
    with Session(db) as session:
        user = session.get(User, admin)
        user.role = "contributor"
        user.grade_short_answers = True
        session.add(user)
        session.commit()
    assert item(admin_headers)["ai_suggested_score"] is None
    with Session(db) as session:
        assert len(session.exec(select(ShortAnswerAiDispatch)).all()) == 1
        grade = session.exec(select(ExamQuestionGrade)).one()
        assert grade.outcome == "ungraded"
        assert grade.points_earned == 0


def test_queue_respects_deferred_and_stale_feedback(api):
    client, db = api
    attempt, version, _ = ready(db)
    _add_pending_queue_grade(db, attempt, version)
    _, headers = _queue_admin_headers(db)
    url = "/api/v1/admin/grading/pending"

    def state(expected, score):
        result = client.get(url, headers=headers)
        assert result.status_code == 200, result.text
        row = result.json()["items"][0]
        assert row["ai_feedback_state"] == expected
        assert row["ai_suggested_score"] == score

    with Session(db) as session:
        row = session.get(ExamAttempt, attempt)
        row.feedback_mode = "deferred"
        session.add(row)
        session.commit()
    state("deferred", None)
    with Session(db) as session:
        row = session.get(ExamAttempt, attempt)
        row.status = "submitted"
        row.submitted_at = datetime.now(UTC)
        session.add(row)
        session.commit()
    state("ready", 1)
    with Session(db) as session:
        key = session.exec(
            select(TextAnswerKey).where(TextAnswerKey.question_version_id == version)
        ).one()
        key.expected_answer = "Changed model answer."
        session.add(key)
        session.commit()
    state("unavailable", None)


def test_question_ai_disabled_never_displays_pending(api):
    client, db = api
    attempt, version, learner = seed(db, ai_assistance_enabled=False)

    response = client.get(
        learner_url(attempt, version),
        headers=auth(learner),
    )
    assert response.status_code == 200
    assert response.json()["state"] == "unavailable"

    _add_pending_queue_grade(db, attempt, version)
    _, headers = _queue_admin_headers(db)

    response = client.get(
        "/api/v1/admin/grading/pending",
        headers=headers,
    )
    assert response.status_code == 200
    item = response.json()["items"][0]
    assert item["ai_feedback_state"] == "unavailable"
    assert item["ai_suggested_score"] is None

    assert run(db) == "idle"

    with Session(db) as session:
        assert session.exec(select(ShortAnswerAiDispatch)).all() == []
        assert session.exec(select(ShortAnswerAiEvaluation)).all() == []


def test_queue_pending_and_terminal_skip(api):
    client, db = api
    attempt, version, _ = seed(db, answer="Contact alice@example.test")
    _add_pending_queue_grade(db, attempt, version)
    _, headers = _queue_admin_headers(db)
    url = "/api/v1/admin/grading/pending"
    first = client.get(url, headers=headers)
    assert first.status_code == 200, first.text
    assert first.json()["items"][0]["ai_feedback_state"] == "pending"
    assert first.json()["items"][0]["ai_suggested_score"] is None
    assert run(db) == "skipped"
    second = client.get(url, headers=headers)
    assert second.status_code == 200, second.text
    assert second.json()["items"][0]["ai_feedback_state"] == "unavailable"
    assert second.json()["items"][0]["ai_suggested_score"] is None


def test_disabling_new_work_preserves_existing_permitted_feedback(api, monkeypatch):
    client, db = api
    attempt, version, learner = ready(db)
    monkeypatch.setenv("AI_SHORT_ANSWER_ENABLED", "false")
    result = client.get(learner_url(attempt, version), headers=auth(learner))
    assert result.status_code == 200
    assert result.json()["state"] == "ready"


@pytest.mark.parametrize("response_count", [1, 3])
def test_ready_queue_feedback_has_bounded_query_count(api, monkeypatch, response_count):
    from app.services.manual_grading_service import pending_responses

    _, db = api

    for _ in range(response_count):
        attempt_id, version_id, _ = ready(db, attempt_status="submitted")
        _add_pending_queue_grade(db, attempt_id, version_id)

    admin_id = add_user(db, "administrator")
    contributor_id = add_user(db, "contributor", True)

    monkeypatch.setattr(OpenAIProvider, "evaluate", forbid_provider)

    for actor_id in (admin_id, contributor_id):
        statements = []

        def capture(
            conn,
            cursor,
            statement,
            parameters,
            context,
            executemany,
            *,
            captured=statements,
        ):
            compiled = context.compiled
            if compiled is not None and getattr(compiled.statement, "is_select", False):
                captured.append(statement)

        with Session(db) as session:
            actor = session.get(User, actor_id)
            assert actor is not None

            event.listen(db, "before_cursor_execute", capture)
            try:
                items = pending_responses(session, actor=actor)
            finally:
                event.remove(db, "before_cursor_execute", capture)

            expected_score = 1 if actor.role == "administrator" else None

            print(
                f"\nReady queue: {actor.role}, "
                f"{response_count} responses, "
                f"{len(statements)} SELECT statements"
            )

        assert len(items) == response_count
        assert all(item["ai_feedback_state"] == "ready" for item in items)
        assert all(item["ai_suggested_score"] == expected_score for item in items)
        assert all(item["max_points"] == 2 for item in items)

        private_fields = {
            "criteria",
            "strengths",
            "improvements",
            "input_digest",
            "expected_answer",
        }

        assert all(private_fields.isdisjoint(item) for item in items)

        assert len(statements) <= 6
