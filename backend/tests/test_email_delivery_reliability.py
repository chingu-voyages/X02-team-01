"""Resend delivery reliability: all transport calls are mocked."""

import io
import json
import ssl
import urllib.error
from email.message import Message
from unittest.mock import Mock

import pytest

from app.services import email_delivery as ed


class Accepted(io.BytesIO):
    status = 200


def rejection(status, name, retry_after=None):
    headers = Message()
    if retry_after is not None:
        headers["Retry-After"] = retry_after
    return urllib.error.HTTPError(
        "https://api.resend.com/emails",
        status,
        "provider error",
        headers,
        io.BytesIO(json.dumps({"name": name, "message": "private detail"}).encode()),
    )


@pytest.fixture
def transport(monkeypatch):
    monkeypatch.setattr(ed.settings, "email_api_key", "re_fake_secret")
    monkeypatch.setattr(ed.settings, "email_from", "sender@example.test")
    send = Mock()
    pause = Mock()
    monkeypatch.setattr("urllib.request.urlopen", send)
    monkeypatch.setattr("time.sleep", pause)
    return send, pause


def send_email():
    ed.ResendSender().send(
        to="receiver@example.test", subject="Verification", body="private token"
    )


@pytest.mark.parametrize(
    "error, delay",
    [
        (lambda: rejection(503, "service_unavailable"), 1),
        (lambda: rejection(429, "rate_limit_exceeded", "2"), 2),
        (lambda: rejection(409, "concurrent_idempotent_requests"), 1),
        (lambda: TimeoutError(), 1),
        (lambda: urllib.error.URLError(TimeoutError()), 1),
        (lambda: ConnectionResetError(), 1),
    ],
)
def test_transient_failure_retries_same_request(transport, error, delay):
    send, pause = transport
    send.side_effect = [error(), Accepted(b'{"id":"test"}')]
    send_email()
    assert send.call_count == 2
    first, second = (call.args[0] for call in send.call_args_list)
    assert first.data == second.data
    assert first.get_header("Idempotency-key") == second.get_header("Idempotency-key")
    assert first.get_header("Idempotency-key")
    pause.assert_called_once_with(delay)


@pytest.mark.parametrize(
    "error",
    [
        lambda: rejection(401, "validation_error"),
        lambda: rejection(403, "validation_error"),
        lambda: rejection(422, "unknown"),
        lambda: rejection(429, "daily_quota_exceeded"),
        lambda: rejection(429, "monthly_quota_exceeded"),
        lambda: rejection(429, "rate_limit_exceeded", "30"),
        lambda: rejection(409, "invalid_idempotent_request"),
        lambda: urllib.error.URLError(ssl.SSLCertVerificationError()),
    ],
)
def test_permanent_or_long_delay_failure_not_retried(transport, error):
    send, pause = transport
    send.side_effect = error()
    with pytest.raises(RuntimeError, match="Resend delivery failed"):
        send_email()
    assert send.call_count == 1
    pause.assert_not_called()


def test_retry_budget_and_safe_logs(transport, caplog):
    send, pause = transport
    send.side_effect = [
        rejection(503, "service_unavailable"),
        rejection(503, "service_unavailable"),
    ]
    with pytest.raises(RuntimeError, match="HTTP 503") as failure:
        send_email()
    assert send.call_count == 2
    pause.assert_called_once_with(1)
    for secret in (
        "private detail",
        "private token",
        "re_fake_secret",
        "receiver@example.test",
    ):
        assert secret not in caplog.text
        assert secret not in str(failure.value)


def test_separate_sends_have_different_idempotency_keys(transport):
    send, pause = transport
    send.side_effect = [Accepted(), Accepted()]
    send_email()
    send_email()
    first, second = (call.args[0] for call in send.call_args_list)
    assert first.get_header("Idempotency-key") != second.get_header("Idempotency-key")
    pause.assert_not_called()
