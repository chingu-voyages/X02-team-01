"""JHEP-235: mixed account mutations and atomic registration on PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Event, Lock
from time import monotonic
from uuid import uuid4

import pytest
from sqlalchemy import event, text
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.core.security import verify_password
from app.models import EmailVerificationToken, PasswordResetToken, User
from app.services import password_reset_service as reset
from app.services import registration_service as registration


@pytest.fixture
def deliveries(monkeypatch):
    messages = []
    lock = Lock()

    class Sender:
        def send(self, *, to, subject, body):
            with lock:
                messages.append(1)

    monkeypatch.setattr(registration, "email_sender", Sender)
    monkeypatch.setattr(reset, "email_sender", Sender)
    return messages


def _run_competing(db, first_action, second_action):
    first_flushed = Event()
    second_connected = Event()
    release_first = Event()
    pids = {}

    def pause(session):
        session.flush()
        first_flushed.set()
        assert release_first.wait(25), "First auth transaction not released"

    def run(label, action):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            if label == "first":
                event.listen(session, "before_commit", pause, once=True)
            else:
                second_connected.set()
            try:
                action(session)
            except (
                registration.InvalidVerificationTokenError,
                reset.InvalidResetTokenError,
            ):
                session.rollback()
                return "invalid"
            except registration.EmailTakenError:
                session.rollback()
                return "email-taken"
            except IntegrityError:
                session.rollback()
                return "integrity-error"
            return "committed"

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(run, "first", first_action)
        try:
            assert first_flushed.wait(10), "First mutation did not reach commit"
            second = workers.submit(run, "second", second_action)
            assert second_connected.wait(10), "Second mutation did not connect"
            assert pids["first"] != pids["second"]
            deadline = monotonic() + 10
            with db.connect() as observer:
                while True:
                    blocked = observer.execute(
                        text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                        {"first": pids["first"], "second": pids["second"]},
                    ).scalar_one()
                    if blocked:
                        break
                    assert not second.done(), "Second mutation bypassed the lock"
                    assert monotonic() < deadline, "No observable lock contention"
                    release_first.wait(0.02)
        finally:
            release_first.set()
        assert first.result(timeout=30) == "committed"
        return second.result(timeout=30)


def _seed_account(db, *, verification=False):
    email = f"auth-edge-{uuid4().hex}@example.test"
    raw = uuid4().hex
    now = datetime.now(UTC)
    with Session(db) as session:
        user = User(email=email, is_verified=not verification)
        session.add(user)
        session.flush()
        user_id = user.id
        if verification:
            token = EmailVerificationToken(
                user_id=user_id,
                token_hash=registration._token_hash(raw),
                expires_at=now + timedelta(hours=1),
            )
        else:
            token = PasswordResetToken(
                user_id=user_id,
                token_hash=reset._token_hash(raw),
                expires_at=now + timedelta(hours=1),
                created_at=now - timedelta(minutes=5),
            )
        session.add(token)
        session.commit()
    return user_id, email, raw


def test_activation_prevents_waiting_resend(isolated_engine, deliveries):
    db = isolated_engine
    user_id, email, raw = _seed_account(db, verification=True)

    def activate(session):
        registration.RegistrationService(session).activate(raw_token=raw)

    def resend(session):
        registration.RegistrationService(session).resend(email=email)

    assert _run_competing(db, activate, resend) == "committed"
    with Session(db) as session:
        user = session.get(User, user_id)
        assert user is not None and user.is_verified
        tokens = session.exec(
            select(EmailVerificationToken).where(
                EmailVerificationToken.user_id == user_id
            )
        ).all()
        assert len(tokens) == 1 and tokens[0].used_at is not None
    assert not deliveries


@pytest.mark.parametrize("operation", ["consume-twice", "issue-first", "consume-first"])
def test_reset_issuance_and_consumption_serialize(
    isolated_engine, deliveries, monkeypatch, operation
):
    db = isolated_engine
    monkeypatch.setattr(reset, "RESET_MIN_INTERVAL_SECONDS", 60)
    user_id, email, raw = _seed_account(db)
    first_password = "FirstQaPass123"
    second_password = "SecondQaPass123"

    def consume(session):
        reset.reset_password(session, raw_token=raw, new_password=first_password)

    def consume_again(session):
        reset.reset_password(session, raw_token=raw, new_password=second_password)

    def issue(session):
        reset.request_reset(session, email=email)

    if operation == "consume-twice":
        assert _run_competing(db, consume, consume_again) == "invalid"
    elif operation == "issue-first":
        assert _run_competing(db, issue, consume) == "invalid"
    else:
        assert _run_competing(db, consume, issue) == "committed"

    with Session(db) as session:
        user = session.get(User, user_id)
        assert user is not None and user.is_verified
        tokens = session.exec(
            select(PasswordResetToken).where(PasswordResetToken.user_id == user_id)
        ).all()
        old_token = next(t for t in tokens if t.token_hash == reset._token_hash(raw))
        assert old_token.used_at is not None
        if operation == "issue-first":
            assert user.hashed_password is None
            assert user.sessions_invalid_before is None
        else:
            assert user.hashed_password is not None
            assert verify_password(first_password, user.hashed_password)
            assert not verify_password(second_password, user.hashed_password)
            assert user.sessions_invalid_before is not None
        if operation == "consume-twice":
            assert len(tokens) == 1
            assert not deliveries
        else:
            assert len(tokens) == 2
            assert sum(t.used_at is None for t in tokens) == 1
            assert len(deliveries) == 1


def _register(session, email):
    return registration.RegistrationService(session).register(
        email=email, full_name="QA Learner", password="RegisterQa123"
    )


def test_duplicate_registration_returns_domain_conflict(isolated_engine, deliveries):
    db = isolated_engine
    email = f"register-edge-{uuid4().hex}@example.test"

    def register(session):
        _register(session, email)

    outcome = _run_competing(db, register, register)
    with Session(db) as session:
        users = session.exec(select(User).where(User.email == email)).all()
        assert len(users) == 1
        tokens = session.exec(
            select(EmailVerificationToken).where(
                EmailVerificationToken.user_id == users[0].id
            )
        ).all()
        assert len(tokens) == 1 and len(deliveries) == 1
    assert outcome == "email-taken"


class InjectedRegistrationError(RuntimeError):
    pass


@pytest.mark.parametrize("stage", ["before-token", "after-token"])
def test_registration_failure_is_atomic_and_retryable(
    isolated_engine, deliveries, monkeypatch, stage
):
    db = isolated_engine
    email = f"register-failure-{uuid4().hex}@example.test"
    original = registration.RegistrationService._issue_token

    def fail(service, user):
        if stage == "after-token":
            original(service, user)
            service._session.flush()
        raise InjectedRegistrationError("Simulated registration failure")

    with monkeypatch.context() as patch:
        patch.setattr(registration.RegistrationService, "_issue_token", fail)
        with Session(db) as session:
            with pytest.raises(InjectedRegistrationError):
                _register(session, email)
            session.rollback()

    with Session(db) as session:
        assert session.exec(select(User).where(User.email == email)).first() is None
        assert not session.exec(select(EmailVerificationToken)).all()
    assert not deliveries

    with Session(db) as session:
        user = _register(session, email)
        assert user.role == "learner" and not user.is_verified
        assert user.last_verification_sent_at is not None
        tokens = session.exec(
            select(EmailVerificationToken).where(
                EmailVerificationToken.user_id == user.id
            )
        ).all()
        assert len(tokens) == 1
    assert len(deliveries) == 1
