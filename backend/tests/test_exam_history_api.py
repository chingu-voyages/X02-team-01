"""JHEP-199 history route and privacy contract."""

from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

from app.api.deps import get_authenticated_subject
from app.api.v1.endpoints import learner_practice_exams
from app.api.v1.router import api_router
from app.db.session import get_session
from app.schemas.exam_history import ExamHistoryOut

HISTORY_URL = "/api/v1/exams/history"


@pytest.fixture
def history_case(monkeypatch):
    owner, other, attempt_id = uuid4(), uuid4(), uuid4()
    session = Mock()
    record = ExamHistoryOut(
        attempt_id=attempt_id,
        practice_exam_id=uuid4(),
        certification_name="Computer Science",
        name="Practice Exam",
        submitted_at=datetime.now(UTC),
        result_status="finalized",
        score_percent=80.0,
        passed=True,
    )
    read = Mock(return_value=[record])
    monkeypatch.setattr(learner_practice_exams, "list_completed_exams", read)
    app = FastAPI()
    app.include_router(api_router, prefix="/api/v1")
    app.dependency_overrides[get_authenticated_subject] = lambda: str(owner)
    app.dependency_overrides[get_session] = lambda: session
    with TestClient(app) as client:
        yield SimpleNamespace(
            app=app,
            client=client,
            owner=owner,
            other=other,
            record=record,
            read=read,
            session=session,
        )


def test_history_is_reachable_uncached_and_bound_to_session_owner(history_case):
    case = history_case
    response = case.client.get(
        HISTORY_URL, params={"learner_id": str(case.other), "user_id": str(case.other)}
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {"attempts": [case.record.model_dump(mode="json")]}
    case.read.assert_called_once_with(case.session, case.owner)
    assert set(case.app.openapi()["paths"][HISTORY_URL]) == {"get"}


def test_empty_history_is_successful(history_case):
    history_case.read.return_value = []
    response = history_case.client.get(HISTORY_URL)
    assert response.status_code == 200
    assert response.json() == {"attempts": []}


def test_unauthenticated_request_never_reads_history(history_case):
    del history_case.app.dependency_overrides[get_authenticated_subject]
    response = history_case.client.get(HISTORY_URL)
    assert response.status_code == 401
    history_case.read.assert_not_called()


def test_malformed_subject_never_reads_history(history_case):
    history_case.app.dependency_overrides[get_authenticated_subject] = lambda: "invalid"
    response = history_case.client.get(HISTORY_URL)
    assert response.status_code == 401
    history_case.read.assert_not_called()


def test_database_failure_returns_safe_retryable_response(history_case):
    history_case.read.side_effect = SQLAlchemyError("private database details")
    response = history_case.client.get(HISTORY_URL)
    assert response.status_code == 503
    assert response.json() == {"detail": "Exam history is temporarily unavailable"}
    assert response.headers["cache-control"] == "no-store"
    assert "private database details" not in response.text


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_history_has_no_mutation_route(history_case, method):
    response = history_case.client.request(method, HISTORY_URL, json={})
    assert response.status_code == 405
    history_case.read.assert_not_called()
