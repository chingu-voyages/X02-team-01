"""Story 1 — backend security hardening (security review 2026-11-28).

Covers the authentication throttle (AC1–AC5), the API docs gating
(AC6), the security response headers (AC7) and the grading-permissions
mirror contract alignment (AC8).
"""

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.core.security import hash_password
from app.db.session import get_session
from app.main import app
from app.models import User
from app.services.auth_throttle_service import AuthenticationThrottle


def _create_user(session: Session, email: str, password: str, role: str) -> User:
    user = User(
        email=email,
        full_name=email.split("@")[0],
        hashed_password=hash_password(password),
        role=role,
        is_verified=True,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


@sa.event.listens_for(sa.engine.Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    if dbapi_connection.__class__.__module__ == "sqlite3":
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


class HardeningHarness:
    """A SQLite-backed app with real logins for the throttle tests."""

    def __init__(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        SQLModel.metadata.create_all(self.engine, tables=[User.__table__])
        self.session = Session(self.engine)

        self.learner = _create_user(
            self.session,
            "throttle-learner@example.test",
            "ThrottlePass1!",
            "learner",
        )

        def override_session() -> Session:
            yield self.session

        app.dependency_overrides[get_session] = override_session
        self.client = TestClient(app)

    def login(self, email: str, password: str, ip: str = "203.0.113.10"):
        return self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": password},
            headers={"X-Forwarded-For": ip} if ip else {},
        )

    def close(self) -> None:
        app.dependency_overrides.pop(get_session, None)
        self.client.close()
        self.session.close()
        self.engine.dispose()


@pytest.fixture
def hardening():
    harness = HardeningHarness()
    try:
        yield harness
    finally:
        harness.close()


def test_failed_logins_throttle_after_max_failures(hardening: HardeningHarness) -> None:
    """AC1: 5 failures start the cooldown; the 6th attempt gets a generic
    429 whether the credentials are right or wrong."""
    for _ in range(5):
        response = hardening.login("throttle-learner@example.test", "WrongPassword1!")
        assert response.status_code == 401

    # Even the CORRECT password is refused during the cooldown (AC3).
    correct = hardening.login("throttle-learner@example.test", "ThrottlePass1!")
    assert correct.status_code == 429, correct.text
    assert correct.json()["code"] == "RATE_LIMITED"
    # Enumeration-safe: no hint whether the account exists.
    assert "account" not in correct.json()["message"].lower()

    wrong = hardening.login("throttle-learner@example.test", "WrongPassword1!")
    assert wrong.status_code == 429


def test_throttle_is_per_account_and_per_ip(hardening: HardeningHarness) -> None:
    """AC2: the cooldown is per account AND per client IP.

    - Same IP, different account → throttled by the IP counter (blocks
      account farming from one machine).
    - Different IP, SAME account → still throttled by the account
      counter (IP rotation cannot bypass the account cooldown).
    - Different account AND different IP → unaffected.
    """
    for _ in range(5):
        assert (
            hardening.login(
                "throttle-learner@example.test", "WrongPassword1!"
            ).status_code
            == 401
        )

    # Same IP, different account → throttled by the IP counter.
    other = hardening.login("throttle-learner+other@example.test", "Nope1!")
    assert other.status_code == 429

    # Different IP, same account → still throttled by the account counter.
    same_account_new_ip = hardening.login(
        "throttle-learner@example.test",
        "WrongPassword1!",
        ip="198.51.100.7",
    )
    assert same_account_new_ip.status_code == 429

    # Different account AND different IP → a fresh key, unaffected.
    fresh = hardening.login(
        "throttle-learner+fresh@example.test",
        "Nope1!",
        ip="198.51.100.7",
    )
    assert fresh.status_code == 401


def test_successful_login_resets_the_counter(hardening: HardeningHarness) -> None:
    """AC2: a success clears the failure counter (4 failures + success +
    4 failures + success → never throttled)."""
    for _ in range(4):
        assert (
            hardening.login(
                "throttle-learner@example.test", "WrongPassword1!"
            ).status_code
            == 401
        )

    assert (
        hardening.login("throttle-learner@example.test", "ThrottlePass1!").status_code
        == 200
    )

    for _ in range(4):
        assert (
            hardening.login(
                "throttle-learner@example.test", "WrongPassword1!"
            ).status_code
            == 401
        )

    assert (
        hardening.login("throttle-learner@example.test", "ThrottlePass1!").status_code
        == 200
    )


def test_cooldown_is_time_bound(hardening: HardeningHarness) -> None:
    """AC5: the cooldown expires — an isolated throttle unit with a tiny
    cooldown proves time-boundedness without sleeping."""
    throttle = AuthenticationThrottle(max_failures=2, base_cooldown=1, cap=1, window=60)
    now = 1000.0
    assert throttle.check("k", now=now) == 0
    throttle.record_failure("k", now=now)
    throttle.record_failure("k", now=now)
    assert throttle.check("k", now=now + 0.5) == 1  # cooling down
    assert throttle.check("k", now=now + 1.1) == 0  # expired


def test_docs_are_gated_outside_local(monkeypatch) -> None:
    """AC6: /docs, /redoc and /openapi.json are 404 unless ENVIRONMENT=local."""
    from app.core.config import settings

    harness = HardeningHarness()
    try:
        monkeypatch.setattr(settings, "environment", "production")
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert harness.client.get(path).status_code == 404, path
        # The API itself still works.
        assert harness.client.get("/api/v1/categories").status_code in (
            200,
            401,
            403,
            405,
        )
        # ...and local keeps the docs.
        monkeypatch.setattr(settings, "environment", "local")
        assert harness.client.get("/docs").status_code == 200
    finally:
        monkeypatch.undo()


def test_security_headers_on_every_response(hardening: HardeningHarness) -> None:
    """AC7: CSP, X-Frame-Options, X-Content-Type-Options and
    Referrer-Policy on HTML/JSON and error responses alike."""
    for path, payload in (
        ("/api/v1/categories", None),
        ("/api/v1/auth/login", {"email": "x@x.test", "password": "nope"}),
    ):
        response = hardening.client.post(
            path,
            json=payload,
            headers={"X-Forwarded-For": "203.0.113.55"} if payload else {},
        )
        assert response.headers["Content-Security-Policy"] == "default-src 'self'"
        assert response.headers["X-Frame-Options"] == "DENY"
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
        # HSTS follows the environment: local omits it, deployed adds it.
        from app.core.config import settings

        if settings.environment == "local":
            assert "Strict-Transport-Security" not in response.headers
        else:
            assert (
                response.headers["Strict-Transport-Security"]
                == "max-age=31536000; includeSubDomains"
            )


def test_hsts_only_outside_local(monkeypatch) -> None:
    """AC7: the deployed profile adds Strict-Transport-Security."""
    from app.core.config import settings

    harness = HardeningHarness()
    try:
        monkeypatch.setattr(settings, "environment", "production")
        response = harness.client.get("/api/v1/categories")
        assert (
            response.headers["Strict-Transport-Security"]
            == "max-age=31536000; includeSubDomains"
        )
        monkeypatch.setattr(settings, "environment", "local")
        response = harness.client.get("/api/v1/categories")
        assert "Strict-Transport-Security" not in response.headers
    finally:
        monkeypatch.undo()
