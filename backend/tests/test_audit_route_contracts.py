"""HTTP-boundary contracts with real FastAPI and a small transactional test domain."""

from collections.abc import Iterator
from typing import Annotated, Literal
from uuid import UUID, uuid4

import pytest
import sqlalchemy as sa
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from pydantic import BaseModel
from sqlalchemy.orm import Session
from test_audit_action_transactions import (
    TransactionEvent,
    TransactionItem,
)
from test_audit_action_transactions import (
    transaction_engine as transaction_engine,
)

from app.api import audit_route
from app.services import audit_action_service as service


class InputRole(BaseModel):
    role: str


class OutputUser(BaseModel):
    id: UUID


class OutputRole(BaseModel):
    user: OutputUser
    role_before: str
    role_after: Literal["learner", "contributor"]


class TrustedUser(BaseModel):
    id: UUID
    role: str


@pytest.fixture
def route_app(transaction_engine, monkeypatch):
    actor_id = uuid4()

    def database() -> Iterator[Session]:
        with Session(transaction_engine) as session:
            yield session

    def authenticated(request: Request):
        role = request.headers.get("X-Test-Role")
        if role is None:
            raise HTTPException(401, "Authentication required")
        return TrustedUser(id=actor_id, role=role)

    def admin_only(user=Depends(audit_route.get_current_user)):  # noqa: B008
        if user.role != "administrator":
            raise HTTPException(403, "Insufficient permissions")
        return user

    def change_account_role(
        user_id: UUID,
        payload: InputRole,
        session: Annotated[Session, Depends(audit_route.get_session)],
    ):
        row = session.get(TransactionItem, user_id)
        if row is None:
            row = TransactionItem(id=user_id, value="learner")
        before = row.value
        row.value = payload.role
        session.add(row)
        session.commit()
        if payload.role == "http_error":
            raise HTTPException(409, "The operation was refused")
        if payload.role == "explode":
            raise RuntimeError("DO-NOT-LOG-password-or-private-answer")
        # Use a structural return object so invalid output can exercise the
        # response-validation boundary AFTER the business transaction commits.
        from types import SimpleNamespace

        return SimpleNamespace(
            user=SimpleNamespace(id=user_id),
            role_before=before,
            role_after=payload.role,
        )

    change_account_role.__module__ = "app.api.v1.endpoints.admin"
    router = APIRouter(
        route_class=audit_route.AuditedAdminRoute,
        dependencies=[Depends(admin_only)],
    )
    router.patch("/users/{user_id}/role", response_model=OutputRole)(
        change_account_role
    )

    @router.get("/read-only")
    def read_only():
        return {"has_audit_context": service.current_audit_attempt.get() is not None}

    api = APIRouter()
    api.include_router(router, prefix="/admin")
    app = FastAPI()
    app.include_router(api, prefix="/api/v1")
    app.dependency_overrides[audit_route.get_session] = database
    app.dependency_overrides[audit_route.get_current_user] = authenticated
    monkeypatch.setattr(
        audit_route, "_new_failure_session", lambda: Session(transaction_engine)
    )
    app.state.test_actor_id = actor_id
    return app


@pytest.fixture
def route_client(route_app):
    with TestClient(route_app) as client:
        yield client


def records(engine):
    with Session(engine) as session:
        return session.scalars(sa.select(TransactionEvent)).all()


def headers(role="administrator"):
    return {"X-Test-Role": role}


def role_path(target=None):
    return f"/api/v1/admin/users/{target or uuid4()}/role"


def test_included_router_records_exactly_once(
    route_client, route_app, transaction_engine
):
    target = uuid4()
    response = route_client.patch(
        role_path(target), json={"role": "contributor"}, headers=headers()
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "private, no-store"
    rows = records(transaction_engine)
    assert len(rows) == 1
    assert rows[0].actor_id == route_app.state.test_actor_id
    assert rows[0].target_id == target
    assert rows[0].outcome == "success"


@pytest.mark.parametrize("role", [None, "learner", "contributor"])
def test_early_authorization_denials_are_recorded_without_mutation(
    route_client, route_app, transaction_engine, role
):
    response = route_client.patch(
        role_path(),
        json={"role": "contributor"},
        headers={} if role is None else headers(role),
    )
    assert response.status_code == (401 if role is None else 403)
    rows = records(transaction_engine)
    assert len(rows) == 1
    assert rows[0].outcome == "failure"
    assert rows[0].actor_id == (None if role is None else route_app.state.test_actor_id)
    with Session(transaction_engine) as session:
        assert session.scalar(sa.select(sa.func.count(TransactionItem.id))) == 0


@pytest.mark.parametrize("kind", ["body", "path", "json"])
def test_validation_before_endpoint_is_audited(route_client, transaction_engine, kind):
    if kind == "json":
        response = route_client.patch(
            role_path(),
            content='{ "private": BROKEN',
            headers={**headers(), "Content-Type": "application/json"},
        )
    else:
        response = route_client.patch(
            role_path("invalid-uuid") if kind == "path" else role_path(),
            json={} if kind == "body" else {"role": "contributor"},
            headers=headers(),
        )
    assert response.status_code == 422
    rows = records(transaction_engine)
    assert len(rows) == 1
    assert rows[0].result_code == "validation_failed"
    if kind == "path":
        assert rows[0].target_id is None
    if kind == "json":
        assert rows[0].actor_id is None


@pytest.mark.parametrize(("role", "status"), [("http_error", 409), ("explode", 500)])
def test_failure_after_domain_commit_is_rolled_back_and_logged(
    route_client, transaction_engine, role, status
):
    response = route_client.patch(role_path(), json={"role": role}, headers=headers())
    assert response.status_code == status
    assert "DO-NOT-LOG" not in response.text
    rows = records(transaction_engine)
    assert len(rows) == 1
    assert rows[0].outcome == "failure"
    with Session(transaction_engine) as session:
        assert session.scalar(sa.select(sa.func.count(TransactionItem.id))) == 0


def test_noop_is_one_unchanged_event(route_client, transaction_engine):
    response = route_client.patch(
        role_path(), json={"role": "learner"}, headers=headers()
    )
    assert response.status_code == 200
    assert records(transaction_engine)[0].result_code == "unchanged"


def test_response_error_after_success_does_not_create_false_failed_event(
    route_client, transaction_engine
):
    response = route_client.patch(
        role_path(), json={"role": "invalid_output"}, headers=headers()
    )
    assert response.status_code == 500
    rows = records(transaction_engine)
    assert len(rows) == 1
    assert rows[0].outcome == "success"
    with Session(transaction_engine) as session:
        assert session.scalar(sa.select(sa.func.count(TransactionItem.id))) == 1


def test_total_audit_outage_returns_explicit_503_without_change(
    route_client, transaction_engine, monkeypatch
):
    def unavailable(session, record):
        raise service.AuditUnavailableError("DO-NOT-LOG")

    monkeypatch.setattr(service, "write_record", unavailable)
    response = route_client.patch(
        role_path(), json={"role": "contributor"}, headers=headers()
    )
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "AUDIT_UNAVAILABLE"
    assert "DO-NOT-LOG" not in response.text
    assert not records(transaction_engine)
    with Session(transaction_engine) as session:
        assert session.scalar(sa.select(sa.func.count(TransactionItem.id))) == 0


def test_failure_record_outage_is_disclosed_instead_of_silent_denial(
    route_client, monkeypatch
):
    def unavailable(session, record):
        raise service.AuditUnavailableError("unavailable")

    monkeypatch.setattr(service, "write_record", unavailable)
    response = route_client.patch(
        role_path(), json={"role": "contributor"}, headers=headers("learner")
    )
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "AUDIT_UNAVAILABLE"


def test_uncertain_commit_has_distinct_safe_response(route_client, monkeypatch):
    def uncertain(parent, current, operation):
        current.commit_attempted = True
        raise service.AuditCommitUncertainError("unconfirmed")

    monkeypatch.setattr(audit_route, "execute_audited_action", uncertain)
    response = route_client.patch(
        role_path(), json={"role": "contributor"}, headers=headers()
    )
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "AUDIT_OUTCOME_UNCERTAIN"
    assert "before retrying" in response.json()["detail"]["message"]


def test_read_routes_are_not_audited_and_context_does_not_leak(
    route_client, transaction_engine
):
    route_client.patch(role_path(), json={"role": "contributor"}, headers=headers())
    response = route_client.get("/api/v1/admin/read-only", headers=headers())
    assert response.status_code == 200
    assert response.json() == {"has_audit_context": False}
    assert len(records(transaction_engine)) == 1
    assert service.current_audit_attempt.get() is None
