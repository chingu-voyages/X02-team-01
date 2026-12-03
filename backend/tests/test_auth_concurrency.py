"""JHEP-235: concurrent authentication mutations on PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Event, Lock
from time import monotonic
from uuid import uuid4

import pytest
from sqlalchemy import event, text
from sqlmodel import Session, select
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.models import EmailVerificationToken, PasswordResetToken, User
from app.services import password_reset_service as reset
from app.services import registration_service as registration


@pytest.mark.parametrize("operation", ["activate", "resend", "request-reset"])
def test_concurrent_authentication_mutations(isolated_engine, monkeypatch, operation):
    db = isolated_engine
    deliveries = []
    delivery_lock = Lock()

    class CapturingSender:
        def send(self, *, to, subject, body):
            # Count delivery attempts without retaining any token or email body.
            with delivery_lock:
                deliveries.append(1)

    sender = CapturingSender()
    monkeypatch.setattr(registration, "email_sender", lambda: sender)
    monkeypatch.setattr(reset, "email_sender", lambda: sender)
    monkeypatch.setattr(registration, "RESEND_MIN_INTERVAL_SECONDS", 60)
    monkeypatch.setattr(reset, "RESET_MIN_INTERVAL_SECONDS", 60)

    email = f"auth-{uuid4().hex}@example.test"
    raw = uuid4().hex
    with Session(db) as session:
        user = User(email=email, is_verified=operation == "request-reset")
        session.add(user)
        session.flush()
        user_id = user.id
        if operation == "activate":
            session.add(
                EmailVerificationToken(
                    user_id=user_id,
                    token_hash=registration._token_hash(raw),
                    expires_at=datetime.now(UTC) + timedelta(hours=1),
                )
            )
        session.commit()

    first_flushed = Event()
    second_connected = Event()
    release_first = Event()
    pids = {}

    def pause_before_commit(session):
        session.flush()
        first_flushed.set()
        assert release_first.wait(25), "First auth transaction was not released"

    def mutate(label):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            if label == "first":
                event.listen(session, "before_commit", pause_before_commit, once=True)
            else:
                second_connected.set()

            try:
                if operation == "activate":
                    registration.RegistrationService(session).activate(raw_token=raw)
                elif operation == "resend":
                    registration.RegistrationService(session).resend(email=email)
                else:
                    reset.request_reset(session, email=email)
            except registration.InvalidVerificationTokenError:
                session.rollback()
                return "invalid"
            except (registration.RateLimitError, reset.RateLimitError):
                session.rollback()
                return "limited"
            return "committed"

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(mutate, "first")
        try:
            assert first_flushed.wait(10), "First auth mutation never reached commit"
            second = workers.submit(mutate, "second")
            assert second_connected.wait(10), "Second auth transaction never connected"
            assert pids["first"] != pids["second"]
            deadline = monotonic() + 10
            with db.connect() as observer:
                while not second.done():
                    blocked = observer.execute(
                        text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                        {"first": pids["first"], "second": pids["second"]},
                    ).scalar_one()
                    if blocked:
                        break
                    assert monotonic() < deadline, "No observable concurrency overlap"
                    release_first.wait(0.02)
        finally:
            release_first.set()
        assert first.result(timeout=30) == "committed"
        second_outcome = second.result(timeout=30)

    with Session(db) as session:
        user = session.get(User, user_id)
        assert user is not None
        if operation == "activate":
            tokens = session.exec(
                select(EmailVerificationToken).where(
                    EmailVerificationToken.user_id == user_id
                )
            ).all()
            assert user.is_verified
            assert len(tokens) == 1
            assert tokens[0].used_at is not None
            assert not deliveries
            assert second_outcome == "invalid"
        elif operation == "resend":
            tokens = session.exec(
                select(EmailVerificationToken).where(
                    EmailVerificationToken.user_id == user_id
                )
            ).all()
            assert not user.is_verified
            assert user.last_verification_sent_at is not None
            assert (second_outcome, len(tokens), len(deliveries)) == ("limited", 1, 1)
        else:
            reset_tokens = session.exec(
                select(PasswordResetToken).where(PasswordResetToken.user_id == user_id)
            ).all()
            live_count = sum(token.used_at is None for token in reset_tokens)
            assert (second_outcome, len(reset_tokens), live_count, len(deliveries)) == (
                "limited",
                1,
                1,
                1,
            )
