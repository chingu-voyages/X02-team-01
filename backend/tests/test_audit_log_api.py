"""Real HTTP routing, role guard, filter and safe-response integration tests."""

from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from app.api.deps import get_current_user
from app.api.v1.endpoints.audit_log import router
from app.db.session import get_session
from app.models.audit_log import AuditLogEvent
from app.models.category import Category
from app.models.certification import Certification
from app.models.question import Question
from app.models.question_version import QuestionVersion
from app.models.user import User
from app.schemas.audit_log import AuditEventInput
from app.services.audit_log_service import record_audit_event

PATH = "/admin/audit-logs"


@pytest.fixture
def api():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    SQLModel.metadata.create_all(
        engine,
        tables=[
            User.__table__,
            Certification.__table__,
            Category.__table__,
            Question.__table__,
            QuestionVersion.__table__,
            AuditLogEvent.__table__,
        ],
    )
    app = FastAPI()
    app.include_router(router, prefix=PATH)

    def database():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = database
    with TestClient(app) as client:
        yield app, client, engine
    app.dependency_overrides.clear()
    engine.dispose()


def sign_in(app, role):
    # Keep the REAL require_administrator guard; override only user resolution.
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id=uuid4(), role=role
    )


def test_anonymous_user_cannot_read_audit_log(api):
    _, client, _ = api
    response = client.get(PATH)
    assert response.status_code == 401
    assert "items" not in response.json()


@pytest.mark.parametrize("role", ["learner", "contributor"])
def test_non_admin_cannot_read_even_by_direct_api_request(api, role):
    app, client, _ = api
    sign_in(app, role)
    response = client.get(PATH)
    assert response.status_code == 403
    assert "items" not in response.json()


def test_admin_gets_empty_state_and_no_store_header(api):
    app, client, _ = api
    sign_in(app, "administrator")
    response = client.get(PATH)
    assert response.status_code == 200
    assert response.json() == {
        "items": [],
        "total": 0,
        "limit": 25,
        "offset": 0,
        "has_more": False,
    }
    assert "no-store" in response.headers["cache-control"]


def test_response_has_only_approved_metadata(api):
    app, client, engine = api
    sign_in(app, "administrator")
    event = AuditEventInput(
        action="account.role_changed",
        actor_id=uuid4(),
        target_type="account",
        target_id=uuid4(),
        outcome="success",
        result_code="completed",
    )
    with Session(engine) as session:
        record_audit_event(session, event)
        session.commit()
    response = client.get(PATH, params={"actor_id": str(event.actor_id)})
    assert response.status_code == 200
    item = response.json()["items"][0]
    assert set(item) == {
        "id",
        "occurred_at",
        "action",
        "actor_id",
        "target_type",
        "target_id",
        "outcome",
        "result_code",
        "actor_name",
        "target_account_name",
        "actor_current_role",
        "question_certification_name",
        "question_category_name",
        "question_current_type",
    }
    assert item["actor_name"] is None
    assert item["target_account_name"] is None
    assert item["occurred_at"].endswith("Z")
    assert response.json()["total"] == 1


def test_resolves_current_names_without_copying_sensitive_fields(api):
    app, client, engine = api
    sign_in(app, "administrator")
    actor_id, target_id = uuid4(), uuid4()
    with Session(engine) as session:
        session.add_all(
            [
                User(
                    id=actor_id,
                    full_name="Test Administrator",
                    email="actor-private@example.test",
                    role="administrator",
                    hashed_password="PRIVATE-HASH",
                    totp_secret_encrypted="PRIVATE-MFA",
                ),
                User(
                    id=target_id,
                    full_name="Test Learner",
                    email="target-private@example.test",
                ),
            ]
        )
        record_audit_event(
            session,
            AuditEventInput(
                action="account.role_changed",
                actor_id=actor_id,
                target_type="account",
                target_id=target_id,
                outcome="success",
                result_code="completed",
            ),
        )
        # A question ID must never be interpreted as an account ID.
        record_audit_event(
            session,
            AuditEventInput(
                action="question.created",
                actor_id=actor_id,
                target_type="question",
                target_id=target_id,
                outcome="success",
                result_code="completed",
            ),
        )
        session.commit()

    response = client.get(PATH, params={"actor_id": str(actor_id)})
    assert response.status_code == 200, response.text
    items = {item["action"]: item for item in response.json()["items"]}
    assert items["account.role_changed"]["actor_name"] == "Test Administrator"
    assert items["account.role_changed"]["actor_current_role"] == "administrator"
    assert items["question.created"]["question_certification_name"] is None
    assert items["account.role_changed"]["target_account_name"] == "Test Learner"
    assert items["question.created"]["target_account_name"] is None
    assert "PRIVATE-" not in response.text
    assert "private@example.test" not in response.text
    assert "no-store" in response.headers["cache-control"]
    with Session(engine) as session:
        actor = session.get(User, actor_id)
        actor.full_name = "Renamed Administrator"
        session.add(actor)
        session.commit()
    updated = client.get(PATH, params={"actor_id": str(actor_id)}).json()
    assert updated["total"] == 2
    assert all(
        item["actor_name"] == "Renamed Administrator" for item in updated["items"]
    )
    sign_in(app, "contributor")
    denied = client.get(PATH)
    assert denied.status_code == 403
    assert "Renamed Administrator" not in denied.text


def test_actor_search_matches_current_identity_before_pagination(api):
    app, client, engine = api
    sign_in(app, "administrator")
    actor_id, other_id = uuid4(), uuid4()
    with Session(engine) as session:
        session.add_all(
            [
                User(
                    id=actor_id, full_name="Search Person", email="unique@example.test"
                ),
                User(id=other_id, full_name="Other Person", email="other@example.test"),
            ]
        )
        for index in range(3):
            record_audit_event(
                session,
                AuditEventInput(
                    action="account.role_changed",
                    actor_id=actor_id,
                    target_type="account",
                    target_id=other_id,
                    outcome="success" if index != 2 else "failure",
                    result_code="completed" if index != 2 else "forbidden",
                ),
            )
        record_audit_event(
            session,
            AuditEventInput(
                action="account.role_changed",
                actor_id=other_id,
                target_type="account",
                target_id=actor_id,
                outcome="success",
                result_code="completed",
            ),
        )
        session.commit()

    for search in (" SEARCH person ", "UNIQUE@EXAMPLE.TEST"):
        response = client.get(PATH, params={"actor_search": search, "limit": 1})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["total"] == 3
        assert len(body["items"]) == 1
        assert body["has_more"] is True
        assert body["items"][0]["actor_id"] == str(actor_id)
        # Email can be searched, but is not returned or duplicated in events.
        assert "unique@example.test" not in response.text
        assert response.headers["cache-control"] == "private, no-store"
    filtered = client.get(
        PATH, params={"actor_search": "search", "outcome": "failure"}
    ).json()
    assert filtered["total"] == 1
    assert filtered["items"][0]["outcome"] == "failure"
    assert client.get(PATH, params={"actor_search": "%"}).json()["total"] == 0
    assert client.get(PATH, params={"actor_search": "_"}).json()["total"] == 0
    assert (
        client.get(
            PATH, params={"actor_search": "search", "actor_id": str(other_id)}
        ).json()["total"]
        == 0
    )
    for role in ("learner", "contributor"):
        sign_in(app, role)
        denied = client.get(PATH, params={"actor_search": "unique@example.test"})
        assert denied.status_code == 403
        assert "Search Person" not in denied.text


def test_question_context_is_current_allowlisted_and_target_specific(api):
    app, client, engine = api
    sign_in(app, "administrator")
    actor_id, cert_id, category_id, question_id = (uuid4() for _ in range(4))
    with Session(engine) as session:
        session.add(
            User(
                id=actor_id,
                email="context@example.test",
                full_name="Context Admin",
                role="administrator",
            )
        )
        session.add(Certification(id=cert_id, name="Computer Science", code="CONTEXT"))
        session.flush()
        session.add(
            Category(id=category_id, certification_id=cert_id, name="Networking")
        )
        session.flush()
        session.add(
            Question(
                id=question_id,
                certification_id=cert_id,
                category_id=category_id,
                difficulty="easy",
                created_by_id=actor_id,
            )
        )
        session.flush()
        for version, question_type in [(1, "multiple_choice"), (2, "short_answer")]:
            session.add(
                QuestionVersion(
                    question_id=question_id,
                    version_number=version,
                    question_text="PRIVATE-QUESTION",
                    explanation="PRIVATE-ANSWER",
                    review_note="PRIVATE-NOTE",
                    question_type=question_type,
                    submitted_by_id=actor_id,
                )
            )
        for action, target_type in [
            ("question.created", "question"),
            ("account.role_changed", "account"),
        ]:
            record_audit_event(
                session,
                AuditEventInput(
                    action=action,
                    target_type=target_type,
                    actor_id=actor_id,
                    target_id=question_id,
                    outcome="success",
                    result_code="completed",
                ),
            )
        session.commit()
    response = client.get(PATH)
    assert response.status_code == 200, response.text
    items = {item["action"]: item for item in response.json()["items"]}
    question = items["question.created"]
    assert question["question_certification_name"] == "Computer Science"
    assert question["question_category_name"] == "Networking"
    assert question["question_current_type"] == "short_answer"
    assert items["account.role_changed"]["question_current_type"] is None
    assert "PRIVATE-" not in response.text
    with Session(engine) as session:
        category = session.get(Category, category_id)
        category.name = "Updated category"
        session.add(category)
        session.commit()
    updated = client.get(PATH, params={"action": "question.created"}).json()["items"][0]
    assert updated["question_category_name"] == "Updated category"
    sign_in(app, "contributor")
    assert client.get(PATH).status_code == 403


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": 101},
        {"offset": -1},
        {"actor_id": "invalid"},
        {"actor_search": "x" * 256},
        {"action": "unknown"},
        {"outcome": "unknown"},
        {"date_from": "invalid"},
        {"date_from": "2026-11-29", "date_to": "2026-11-28"},
    ],
)
def test_invalid_filters_return_422_without_results(api, params):
    app, client, _ = api
    sign_in(app, "administrator")
    response = client.get(PATH, params=params)
    assert response.status_code == 422
    assert "items" not in response.json()


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_no_public_log_mutation_endpoint_exists(api, method):
    app, client, _ = api
    sign_in(app, "administrator")
    assert client.request(method, PATH, json={"outcome": "success"}).status_code == 405


@pytest.mark.parametrize(
    ("role", "expected_status"),
    [
        pytest.param(None, 401, id="anonymous"),
        pytest.param("learner", 403, id="learner"),
        pytest.param("contributor", 403, id="contributor"),
        pytest.param("administrator", 200, id="administrator"),
    ],
)
def test_route_is_registered_in_the_application_router(api, role, expected_status):
    from app.api.v1.router import api_router

    _, _, engine = api

    # Use a fresh app with ONLY the application's aggregate router. Reusing the
    # fixture's app would hide missing registration because it already mounts
    # the audit router directly. Do not inspect FastAPI's private route tree.
    application = FastAPI()
    application.include_router(api_router)

    def database():
        with Session(engine) as session:
            yield session

    # Reuse the isolated in-memory database, never the configured project DB.
    # Keep the real require_administrator guard, including on the aggregate path.
    application.dependency_overrides[get_session] = database
    if role is not None:
        sign_in(application, role)

    try:
        with TestClient(application) as client:
            response = client.get(PATH, follow_redirects=False)

        assert response.status_code == expected_status, response.text
        if expected_status == 200:
            assert response.json() == {
                "items": [],
                "total": 0,
                "limit": 25,
                "offset": 0,
                "has_more": False,
            }
            assert "no-store" in response.headers["cache-control"]
        else:
            assert "items" not in response.json()
    finally:
        application.dependency_overrides.clear()


@pytest.mark.parametrize("event_count", [1, 25, 100])
def test_audit_listing_has_bounded_query_count(api, event_count):
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import event

    app, client, engine = api
    sign_in(app, "administrator")

    actor_id = uuid4()
    target_id = uuid4()
    question_id = uuid4()
    certification_id = uuid4()
    category_id = uuid4()
    now = datetime.now(UTC)

    with Session(engine) as session:
        session.add_all(
            [
                User(
                    id=actor_id,
                    email="performance-admin@example.test",
                    full_name="Performance Administrator",
                    role="administrator",
                ),
                User(
                    id=target_id,
                    email="performance-learner@example.test",
                    full_name="Performance Learner",
                ),
                Certification(
                    id=certification_id,
                    name="Performance Certification",
                    code=uuid4().hex[:12],
                ),
            ]
        )
        session.flush()

        session.add(
            Category(
                id=category_id,
                certification_id=certification_id,
                name="Performance Category",
            )
        )
        session.flush()

        session.add(
            Question(
                id=question_id,
                certification_id=certification_id,
                category_id=category_id,
                difficulty="easy",
                created_by_id=actor_id,
            )
        )
        session.flush()

        session.add(
            QuestionVersion(
                question_id=question_id,
                version_number=1,
                question_text="PRIVATE QUESTION CONTENT",
                question_type="multiple_choice",
                submitted_by_id=actor_id,
            )
        )
        session.flush()

        for index in range(event_count):
            for action, target_type, item_id, position in (
                ("account.role_changed", "account", target_id, 0),
                ("question.created", "question", question_id, 1),
            ):
                record_audit_event(
                    session,
                    AuditEventInput(
                        action=action,
                        actor_id=actor_id,
                        target_type=target_type,
                        target_id=item_id,
                        outcome="success",
                        result_code="completed",
                        occurred_at=now + timedelta(microseconds=index * 2 + position),
                    ),
                )

        session.commit()

    statements = []

    def capture(conn, cursor, statement, parameters, context, executemany):
        compiled = context.compiled
        if compiled is not None and getattr(compiled.statement, "is_select", False):
            statements.append(statement)

    event.listen(engine, "before_cursor_execute", capture)

    try:
        response = client.get(
            PATH,
            params={
                "actor_search": "Performance Administrator",
                "limit": 100,
            },
        )
    finally:
        event.remove(engine, "before_cursor_execute", capture)

    assert response.status_code == 200, response.text

    body = response.json()
    items = body["items"]

    assert body["total"] == event_count * 2
    assert len(items) == min(event_count * 2, 100)
    assert body["has_more"] == (event_count * 2 > 100)

    assert all(item["actor_name"] == "Performance Administrator" for item in items)

    accounts = [item for item in items if item["target_type"] == "account"]

    questions = [item for item in items if item["target_type"] == "question"]

    assert accounts
    assert questions

    assert all(
        item["target_account_name"] == "Performance Learner" for item in accounts
    )

    assert all(
        item["question_category_name"] == "Performance Category"
        and item["question_current_type"] == "multiple_choice"
        for item in questions
    )

    assert "PRIVATE QUESTION CONTENT" not in response.text
    assert "performance-admin@example.test" not in response.text
    assert "performance-learner@example.test" not in response.text

    print(f"\nAudit events: {event_count * 2}, {len(statements)} SELECT statements")

    assert len(statements) == 4
