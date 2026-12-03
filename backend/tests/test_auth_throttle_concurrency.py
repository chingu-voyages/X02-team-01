"""JHEP-235: request cooldowns and authentication under concurrency."""

import hashlib
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Event
from time import monotonic
from unittest.mock import Mock
from uuid import uuid4

import pyotp
import pytest
from fastapi import Request
from sqlalchemy import event, text
from sqlmodel import Session, select
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.api.v1.endpoints import auth
from app.models import MfaLoginChallenge, MfaRecoveryCode, User
from app.schemas.auth import (
    LearnerLoginIn,
    PasswordResetRequestIn,
    ResendVerificationIn,
    UserRegistrationIn,
)
from app.services import mfa_service
from app.services.auth_throttle_service import AuthenticationThrottle


def _request(ip="203.0.113.10"):
    return Request({"type": "http", "headers": [], "client": (ip, 12345)})


@pytest.mark.parametrize(
    ("operation", "key"),
    [
        ("register", "register:203.0.113.10"),
        ("resend", "resend:qa@example.com"),
        ("resend", "resend:ip:203.0.113.10"),
        ("forgot", "forgot:ip:203.0.113.10"),
    ],
)
def test_cooldown_is_enforced_before_auth_mutation(monkeypatch, operation, key):
    throttle = AuthenticationThrottle(max_failures=1)
    monkeypatch.setattr(auth, "authentication_throttle", throttle)
    throttle.record_failure(key)
    assert throttle.check(key) > 0
    email = "qa@example.com"
    service = Mock()
    service.register.return_value = User(email=email, full_name="QA Learner")
    reset = Mock()
    monkeypatch.setattr(auth, "request_reset", reset)
    request = _request()

    with pytest.raises(auth.CodedAuthError) as error:
        if operation == "register":
            auth.register(
                UserRegistrationIn(
                    email=email, full_name="QA Learner", password="ExamplePass1"
                ),
                service,
                request,
            )
        elif operation == "resend":
            auth.resend_verification(
                ResendVerificationIn(email=email), request, service
            )
        else:
            auth.forgot_password(request, PasswordResetRequestIn(email=email), Mock())
    assert (error.value.status_code, error.value.code) == (429, "RATE_LIMITED")
    service.register.assert_not_called()
    service.resend.assert_not_called()
    reset.assert_not_called()


def _wait_for_overlap(db, second, pids, release):
    """Observe a competing request finishing or waiting on the database."""
    deadline = monotonic() + 10
    with db.connect() as observer:
        while not second.done():
            blocked = observer.execute(
                text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                {"first": pids["first"], "second": pids["second"]},
            ).scalar_one()
            if blocked:
                return
            assert monotonic() < deadline, "No observable concurrency overlap"
            release.wait(0.02)


@pytest.mark.parametrize("same_account", [True, False], ids=["account", "ip"])
def test_parallel_login_respects_failure_budget(
    isolated_engine, monkeypatch, same_account
):
    db = isolated_engine
    throttle = AuthenticationThrottle(max_failures=1)
    monkeypatch.setattr(auth, "authentication_throttle", throttle)
    first_email = f"login-{uuid4().hex}@example.test"
    second_email = first_email if same_account else f"login-{uuid4().hex}@example.test"
    with Session(db) as session:
        for email in {first_email, second_email}:
            session.add(
                User(email=email, hashed_password="test-hash", is_verified=True)
            )
        session.commit()

    first_verifying = Event()
    second_connected = Event()
    release = Event()
    pids = {}
    calls = []

    def reject_password(_password, _hash):
        # Only the first request pauses; all credentials are synthetic.
        calls.append(1)
        if len(calls) == 1:
            first_verifying.set()
            assert release.wait(25), "First login was not released"
        return False

    monkeypatch.setattr(auth, "verify_password", reject_password)

    def login(label, email, ip):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            if label == "second":
                second_connected.set()
            try:
                auth.login(
                    LearnerLoginIn(email=email, password="WrongPass1"),
                    _request(ip),
                    session,
                )
            except auth.CodedAuthError as exc:
                return exc.status_code, exc.code
            raise AssertionError("Invalid credentials unexpectedly authenticated")

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(login, "first", first_email, "203.0.113.10")
        try:
            assert first_verifying.wait(10), "First login never reached verification"
            second = workers.submit(
                login,
                "second",
                second_email,
                "203.0.113.11" if same_account else "203.0.113.10",
            )
            assert second_connected.wait(10), "Second login never connected"
            assert pids["first"] != pids["second"]
            _wait_for_overlap(db, second, pids, release)
        finally:
            release.set()
        assert first.result(timeout=30) == (401, "INVALID_CREDENTIALS")
        assert second.result(timeout=30) == (429, "RATE_LIMITED")
    assert len(calls) == 1


@pytest.mark.parametrize("recovery", [False, True], ids=["challenge", "recovery-code"])
def test_concurrent_mfa_factor_consumed_once(isolated_engine, monkeypatch, recovery):
    db = isolated_engine
    monkeypatch.setattr(mfa_service.settings, "mfa_encryption_key", "local-qa-only")
    secret = pyotp.random_base32()
    code = uuid4().hex[:10].upper() if recovery else pyotp.TOTP(secret).now()
    now = datetime.now(UTC)
    with Session(db) as session:
        user = User(
            email=f"mfa-{uuid4().hex}@example.test",
            role="administrator",
            is_verified=True,
            mfa_enrolled_at=now - timedelta(minutes=1),
            totp_secret_encrypted=mfa_service._fernet()
            .encrypt(secret.encode())
            .decode(),
        )
        session.add(user)
        session.flush()
        user_id = user.id
        challenges = [
            MfaLoginChallenge(
                user_id=user_id, created_at=now, expires_at=now + timedelta(minutes=5)
            )
            for _ in range(2 if recovery else 1)
        ]
        session.add_all(challenges)
        if recovery:
            session.add(
                MfaRecoveryCode(
                    user_id=user_id,
                    code_hash=hashlib.sha256(code.encode()).hexdigest(),
                )
            )
        session.flush()
        first_id, second_id = str(challenges[0].id), str(challenges[-1].id)
        session.commit()

    first_flushed = Event()
    second_connected = Event()
    release = Event()
    pids = {}

    def pause_before_commit(session):
        session.flush()
        first_flushed.set()
        assert release.wait(25), "First MFA transaction was not released"

    def verify(label, challenge_id):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            user = session.get(User, user_id)
            assert user is not None
            if label == "first":
                event.listen(session, "before_commit", pause_before_commit, once=True)
            else:
                second_connected.set()
            try:
                if recovery:
                    mfa_service.verify_recovery_code(
                        session, user=user, challenge_id=challenge_id, code=code
                    )
                else:
                    mfa_service.verify_challenge(
                        session, user=user, challenge_id=challenge_id, code=code
                    )
            except (mfa_service.InvalidMfaCodeError, mfa_service.ChallengeLockedError):
                return "invalid"
            return "verified"

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(verify, "first", first_id)
        try:
            assert first_flushed.wait(10), "First MFA mutation never reached commit"
            second = workers.submit(verify, "second", second_id)
            assert second_connected.wait(10), "Second MFA transaction never connected"
            assert pids["first"] != pids["second"]
            _wait_for_overlap(db, second, pids, release)
        finally:
            release.set()
        assert first.result(timeout=30) == "verified"
        assert second.result(timeout=30) == "invalid"

    with Session(db) as session:
        challenges = session.exec(
            select(MfaLoginChallenge).where(MfaLoginChallenge.user_id == user_id)
        ).all()
        assert sum(challenge.consumed for challenge in challenges) == 1
        if recovery:
            codes = session.exec(
                select(MfaRecoveryCode).where(MfaRecoveryCode.user_id == user_id)
            ).all()
            assert len(codes) == 1
            assert codes[0].used_at is not None
