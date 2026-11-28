"""Journal HTTP contracts; actual authorization predicates are tested with Postgres."""

from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.deps import get_authenticated_subject
from app.api.v1.endpoints.journal import get_journal_service, router
from app.schemas.exam_question_review import CompletedQuestionReviewOut
from app.schemas.journal import SavedQuestionPageOut, SavedQuestionStateOut
from app.services.exam_question_review_service import HistoricalReviewUnavailableError
from app.services.exam_service import ExamAttemptNotFoundError
from app.services.grading_service import AttemptNotSubmittedError
from app.services.journal_service import SavedQuestionNotFoundError


@pytest.fixture
def journal_api():
    learner_id, attempt_id, version_id, entry_id = (uuid4() for _ in range(4))
    state = SavedQuestionStateOut(
        saved=True, entry_id=entry_id, saved_at=datetime.now(UTC)
    )
    detail = CompletedQuestionReviewOut(
        attempt_id=attempt_id,
        question_version_id=version_id,
        position=1,
        question_count=1,
        question_text="Historical question",
        question_type="multiple_choice",
        allows_multiple_answers=False,
        question_status="unanswered",
        explanation="Released explanation",
    )
    service = SimpleNamespace(
        state=Mock(return_value=state),
        save=Mock(return_value=state),
        remove=Mock(return_value=None),
        remove_entry=Mock(return_value=None),
        read=Mock(return_value=detail),
        list_entries=Mock(
            return_value=SavedQuestionPageOut(total=0, limit=20, offset=0)
        ),
    )
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/journal")
    app.dependency_overrides[get_authenticated_subject] = lambda: str(learner_id)
    app.dependency_overrides[get_journal_service] = lambda: service
    with TestClient(app) as client:
        yield SimpleNamespace(
            app=app,
            client=client,
            service=service,
            learner_id=learner_id,
            attempt_id=attempt_id,
            version_id=version_id,
            entry_id=entry_id,
            target=f"/api/v1/journal/attempts/{attempt_id}/questions/{version_id}",
            entry=f"/api/v1/journal/{entry_id}",
        )


CASES = [
    ("GET", "list", "list_entries", 200),
    ("GET", "target", "state", 200),
    ("PUT", "target", "save", 200),
    ("DELETE", "target", "remove", 204),
    ("GET", "review", "read", 200),
    ("DELETE", "entry", "remove_entry", 204),
]


def _url(case, kind):
    if kind == "list":
        return "/api/v1/journal"
    if kind == "review":
        return case.entry + "/review"
    return getattr(case, kind)


@pytest.mark.parametrize("method,kind,action,code", CASES)
def test_routes_use_token_identity_and_never_cache(
    journal_api, method, kind, action, code
):
    case = journal_api
    # Supplying a different learner ID in the query cannot select another user.
    response = case.client.request(
        method, _url(case, kind), params={"learner_id": str(uuid4())}
    )
    assert response.status_code == code
    assert response.headers["cache-control"] == "no-store"
    assert (
        getattr(case.service, action).call_args.kwargs["learner_id"] == case.learner_id
    )
    if code == 204:
        assert response.content == b""


@pytest.mark.parametrize("method,kind,action,code", CASES)
def test_every_route_requires_authentication(journal_api, method, kind, action, code):
    case = journal_api
    del case.app.dependency_overrides[get_authenticated_subject]
    assert case.client.request(method, _url(case, kind)).status_code == 401
    getattr(case.service, action).assert_not_called()


@pytest.mark.parametrize("method,kind,action,code", CASES)
def test_invalid_authenticated_subject_never_reaches_service(
    journal_api, method, kind, action, code
):
    case = journal_api
    case.app.dependency_overrides[get_authenticated_subject] = lambda: "invalid-subject"
    assert case.client.request(method, _url(case, kind)).status_code == 401
    getattr(case.service, action).assert_not_called()


@pytest.mark.parametrize(
    "method,action", [("GET", "state"), ("PUT", "save"), ("DELETE", "remove")]
)
@pytest.mark.parametrize(
    "error,code,detail",
    [
        (ExamAttemptNotFoundError, 404, "Exam attempt not found"),
        (
            AttemptNotSubmittedError,
            409,
            "Complete this exam before saving or reviewing its questions.",
        ),
    ],
)
def test_attempt_errors_never_disclose_private_context(
    journal_api, method, action, error, code, detail
):
    case = journal_api
    getattr(case.service, action).side_effect = error("PRIVATE INTERNAL CONTEXT")
    response = case.client.request(method, case.target)
    assert response.status_code == code
    assert response.json() == {"detail": detail}
    assert response.headers["cache-control"] == "no-store"
    assert "PRIVATE" not in response.text


@pytest.mark.parametrize(
    "method,kind,action",
    [("GET", "review", "read"), ("DELETE", "entry", "remove_entry")],
)
def test_unknown_and_foreign_entries_have_safe_errors(
    journal_api, method, kind, action
):
    case = journal_api
    getattr(case.service, action).side_effect = SavedQuestionNotFoundError("PRIVATE")
    response = case.client.request(method, _url(case, kind))
    assert response.status_code == 404
    assert response.json() == {"detail": "Saved question not found"}
    assert response.headers["cache-control"] == "no-store"


def test_review_unavailable_is_recoverable_and_does_not_expose_internal_data(
    journal_api,
):
    case = journal_api
    case.service.read.side_effect = HistoricalReviewUnavailableError("PRIVATE")
    response = case.client.get(case.entry + "/review")
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "QUESTION_REVIEW_UNAVAILABLE"
    assert "PRIVATE" not in response.text


@pytest.mark.parametrize("query", ["limit=0", "limit=101", "offset=-1", "offset=nope"])
def test_invalid_pagination_is_rejected_before_query(journal_api, query):
    case = journal_api
    assert case.client.get(f"/api/v1/journal?{query}").status_code == 422
    case.service.list_entries.assert_not_called()


@pytest.mark.parametrize("identifier", ["attempt_id", "version_id"])
@pytest.mark.parametrize(
    "method,action", [("GET", "state"), ("PUT", "save"), ("DELETE", "remove")]
)
def test_malformed_target_identifiers_are_rejected(
    journal_api, identifier, method, action
):
    case = journal_api
    url = case.target.replace(str(getattr(case, identifier)), "not-a-uuid")
    assert case.client.request(method, url).status_code == 422
    getattr(case.service, action).assert_not_called()


def test_journal_routes_are_registered_once_in_real_api():
    from app.api.v1.router import api_router

    app = FastAPI()
    app.include_router(api_router, prefix="/api/v1")
    paths = app.openapi()["paths"]
    assert set(paths["/api/v1/journal"]) == {"get"}
    target = "/api/v1/journal/attempts/{attempt_id}/questions/{question_version_id}"
    assert set(paths[target]) == {"get", "put", "delete"}
    assert set(paths["/api/v1/journal/{entry_id}/review"]) == {"get"}
    assert set(paths["/api/v1/journal/{entry_id}"]) == {"delete"}
