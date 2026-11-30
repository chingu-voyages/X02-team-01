"""JHEP-73: completed review entry contract and fail-closed service boundary."""

from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.deps import get_authenticated_subject
from app.api.v1.endpoints.exams import get_exam_service, router
from app.db.session import get_session
from app.services.exam_review_service import completed_review_payload
from app.services.exam_service import ExamAttemptNotFoundError
from app.services.grading_service import AttemptNotSubmittedError


@pytest.fixture
def review_api():
    attempt_id, owner_id, version_id = uuid4(), uuid4(), uuid4()
    attempt = SimpleNamespace(id=attempt_id, status="submitted", question_count=1)
    service = Mock()
    service.get_owned_attempt.return_value = attempt
    session = Mock()
    session.exec.return_value.all.return_value = [
        (
            SimpleNamespace(question_version_id=version_id, position=1),
            SimpleNamespace(
                question_text="  Original   question?  ",
                question_type="multiple_choice",
                explanation="Private answer explanation",
            ),
            SimpleNamespace(outcome="correct", feedback="Private grading notes"),
            SimpleNamespace(text_response="Private learner response"),
        )
    ]
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/exams")
    app.dependency_overrides[get_authenticated_subject] = lambda: str(owner_id)
    app.dependency_overrides[get_exam_service] = lambda: service
    app.dependency_overrides[get_session] = lambda: session
    with TestClient(app) as client:
        yield SimpleNamespace(
            app=app,
            client=client,
            attempt=attempt,
            owner_id=owner_id,
            version_id=version_id,
            service=service,
            session=session,
            url=f"/api/v1/exams/{attempt_id}/review",
        )


def test_completed_review_response_is_exactly_preview_only(review_api):
    case = review_api
    response = case.client.get(case.url, params={"learner_id": str(uuid4())})
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "attempt_id": str(case.attempt.id),
        "status": "submitted",
        "question_count": 1,
        "questions": [
            {
                "question_version_id": str(case.version_id),
                "position": 1,
                "preview": "Original question?",
                "status": "correct",
            }
        ],
    }
    case.service.get_owned_attempt.assert_called_once_with(
        attempt_id=case.attempt.id, learner_id=case.owner_id
    )
    case.session.exec.assert_called_once()


@pytest.mark.parametrize("reason", ["foreign owner", "unknown attempt"])
def test_ownership_failure_never_queries_question_content(review_api, reason):
    case = review_api
    case.service.get_owned_attempt.side_effect = ExamAttemptNotFoundError(reason)
    response = case.client.get(case.url)
    assert response.status_code == 404
    assert response.json() == {"detail": "Exam attempt not found"}
    case.session.exec.assert_not_called()


def test_unfinished_attempt_is_refused_before_any_question_query(review_api):
    case = review_api
    case.attempt.status = "in_progress"
    response = case.client.get(case.url)
    assert response.status_code == 409
    assert response.json() == {"detail": "Attempt has not been submitted"}
    case.session.exec.assert_not_called()


def test_service_itself_rejects_unfinished_attempt_before_database_access():
    session = Mock()
    with pytest.raises(AttemptNotSubmittedError):
        completed_review_payload(session, SimpleNamespace(status="in_progress"))
    assert session.mock_calls == []


def test_invalid_subject_never_resolves_attempt(review_api):
    case = review_api
    case.app.dependency_overrides[get_authenticated_subject] = lambda: "not-a-uuid"
    response = case.client.get(case.url)
    assert response.status_code == 401
    case.service.get_owned_attempt.assert_not_called()
    case.session.exec.assert_not_called()


def test_malformed_attempt_id_never_resolves_attempt(review_api):
    case = review_api
    response = case.client.get("/api/v1/exams/not-a-uuid/review")
    assert response.status_code == 422
    case.service.get_owned_attempt.assert_not_called()
    case.session.exec.assert_not_called()


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_review_is_not_an_alternate_mutation_endpoint(review_api, method):
    case = review_api
    response = case.client.request(method, case.url, json={"score": 100})
    assert response.status_code == 405
    case.service.get_owned_attempt.assert_not_called()
    case.session.exec.assert_not_called()
