"""Registration verification email delivery (JHEP-24).

`EmailSender` is the transport protocol; four adapters ship:

- `ConsoleSender`  — the default: writes the link to the log
  (deterministic for tests/CI; no mail server required).
- `MailpitSender`  — the local demo catcher (the email visible in
  Mailpit's web UI).
- `SmtpSender`     — the UNIVERSAL production transport: any SMTP
  provider (Gmail app-password, Mailgun, SES, SendGrid, Brevo, the
  company mail relay) configured entirely through environment
  variables.
- `ResendSender`   — Resend's HTTPS API (the JHEP-102-confirmed
  production candidate).

Fail-fast rule (per docs/configuration.md's "the backend fails fast on
missing config"): a transport selected in `EMAIL_DELIVERY` whose
credentials are missing raises at factory time — a misconfigured
production email is a launch-blocking error, not a silent log-only mode.
"""

import logging
import smtplib
from email.message import EmailMessage
from typing import Protocol

from app.core.config import settings

logger = logging.getLogger(__name__)


class EmailSender(Protocol):
    def send(self, *, to: str, subject: str, body: str) -> None: ...


class ConsoleSender:
    """Default transport: the link is logged with the recipient and
    subject, so unit tests and CI never require a mail server."""

    def send(self, *, to: str, subject: str, body: str) -> None:
        logger.info("EMAIL to=%s subject=%s link=%s", to, subject, body)


class MailpitSender:
    """Local demo transport: delivers via Mailpit's SMTP catcher so the
    verification email — and its one-time link — is visible in Mailpit's
    browser UI (compose port 8025)."""

    def send(self, *, to: str, subject: str, body: str) -> None:
        message = EmailMessage()
        message["From"] = settings.email_from
        message["To"] = to
        message["Subject"] = subject
        message.set_content(body)

        with smtplib.SMTP(
            settings.email_smtp_host, settings.email_smtp_port, timeout=10
        ) as smtp:
            smtp.send_message(message)


class SmtpSender:
    """Universal production transport: any SMTP provider, configured
    entirely through environment variables (host/port/user/password/
    STARTTLS). Gmail app-passwords, Mailgun, SES, SendGrid, Brevo, or the
    company's own mail relay — the adapter is identical."""

    def send(self, *, to: str, subject: str, body: str) -> None:
        message = EmailMessage()
        message["From"] = settings.email_from
        message["To"] = to
        message["Subject"] = subject
        message.set_content(body)

        if settings.email_smtp_starttls:
            with smtplib.SMTP(
                settings.email_smtp_host, settings.email_smtp_port, timeout=15
            ) as smtp:
                smtp.ehlo()
                smtp.starttls()
                if settings.email_smtp_user:
                    smtp.login(settings.email_smtp_user, settings.email_smtp_password)
                smtp.send_message(message)
        else:
            with smtplib.SMTP_SSL(
                settings.email_smtp_host, settings.email_smtp_port, timeout=15
            ) as smtp:
                if settings.email_smtp_user:
                    smtp.login(settings.email_smtp_user, settings.email_smtp_password)
                smtp.send_message(message)


class ResendSender:
    """Bounded retries with one provider idempotency key per logical send."""

    _MAX_ATTEMPTS = 2
    _TIMEOUT_SECONDS = 10
    _MAX_RETRY_DELAY = 3
    _RETRYABLE_STATUS = {408, 500, 502, 503, 504}
    _KNOWN_ERRORS = {
        "daily_quota_exceeded",
        "monthly_quota_exceeded",
        "rate_limit_exceeded",
        "concurrent_idempotent_requests",
        "invalid_idempotent_request",
        "validation_error",
        "missing_api_key",
        "restricted_api_key",
        "suspended_api_key",
        "invalid_permission",
        "application_error",
        "service_unavailable",
        "dns_lookup_failed",
    }

    @classmethod
    def _error_name(cls, error):
        # Provider bodies may contain private data. Log only recognized codes.
        import json

        try:
            body = json.loads(error.read(4096))
            name = body.get("name") if isinstance(body, dict) else None
            return (
                name
                if isinstance(name, str) and name in cls._KNOWN_ERRORS
                else "unknown"
            )
        except (ValueError, OSError):
            return "unknown"

    @classmethod
    def _retry_delay(cls, header):
        from datetime import UTC, datetime
        from email.utils import parsedate_to_datetime

        if header is None:
            return 1.0
        try:
            seconds = int(header)
        except (TypeError, ValueError):
            try:
                date = parsedate_to_datetime(header)
                if date.tzinfo is None:
                    date = date.replace(tzinfo=UTC)
                seconds = (date - datetime.now(UTC)).total_seconds()
            except (TypeError, ValueError, OverflowError):
                return 1.0
        # Do not retry earlier than the provider requested. Long delays
        # belong to an explicit user retry (or future durable queue).
        if seconds > cls._MAX_RETRY_DELAY:
            return None
        return max(1.0, seconds)

    def send(self, *, to: str, subject: str, body: str) -> None:
        import json
        import ssl
        import time
        import urllib.error
        import urllib.request
        from uuid import uuid4

        request_key = str(uuid4())
        request = urllib.request.Request(
            "https://api.resend.com/emails",
            data=json.dumps(
                {
                    "from": settings.email_from,
                    "to": [to],
                    "subject": subject,
                    "text": body,
                }
            ).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {settings.email_api_key}",
                "Content-Type": "application/json",
                "User-Agent": "JHEP-backend/1.0 (resend adapter)",
                "Idempotency-Key": request_key,
            },
            method="POST",
        )
        for attempt in range(1, self._MAX_ATTEMPTS + 1):
            retryable = False
            retry_after = None
            try:
                with urllib.request.urlopen(
                    request, timeout=self._TIMEOUT_SECONDS
                ) as response:
                    if not 200 <= response.status < 300:
                        raise RuntimeError(
                            f"Resend unexpected HTTP status: {response.status}"
                        )
                    logger.info(
                        "Resend accepted email request: request_id=%s attempt=%s status=%s",
                        request_key,
                        attempt,
                        response.status,
                    )
                    return
            except urllib.error.HTTPError as exc:
                try:
                    code = self._error_name(exc)
                    retry_after = (
                        exc.headers.get("Retry-After") if exc.headers else None
                    )
                    status = exc.code
                finally:
                    exc.close()
                failure = f"HTTP {status} ({code})"
                retryable = (
                    status in self._RETRYABLE_STATUS
                    or (status == 429 and code == "rate_limit_exceeded")
                    or (status == 409 and code == "concurrent_idempotent_requests")
                )
            except urllib.error.URLError as exc:
                failure = f"transport {type(exc.reason).__name__}"
                retryable = not isinstance(exc.reason, ssl.SSLError)
            except (TimeoutError, ConnectionError) as exc:
                failure = f"transport {type(exc).__name__}"
                retryable = True

            delay = self._retry_delay(retry_after) if retryable else None
            if attempt == self._MAX_ATTEMPTS or delay is None:
                logger.warning(
                    "Resend email request failed: request_id=%s attempt=%s reason=%s",
                    request_key,
                    attempt,
                    failure,
                )
                # Do not chain provider errors containing potentially private bodies.
                raise RuntimeError(f"Resend delivery failed: {failure}") from None
            logger.warning(
                "Resend email retry: request_id=%s attempt=%s reason=%s delay=%s",
                request_key,
                attempt,
                failure,
                delay,
            )
            time.sleep(delay)


def email_sender() -> EmailSender:
    """Select the transport by settings switch (`email_delivery`).

    Fail-fast: a selected transport whose credentials are missing raises
    (instead of silently falling back to console) — a misconfigured
    production email must block startup, per the repo's configuration
    philosophy.
    """
    delivery = settings.email_delivery

    if delivery == "console":
        return ConsoleSender()
    if delivery == "mailpit":
        return MailpitSender()
    if delivery == "smtp":
        if not settings.email_smtp_user or not settings.email_smtp_password:
            raise RuntimeError(
                "EMAIL_DELIVERY=smtp requires EMAIL_SMTP_USER and "
                "EMAIL_SMTP_PASSWORD in the environment"
            )
        return SmtpSender()
    if delivery == "resend":
        if not settings.email_api_key:
            raise RuntimeError(
                "EMAIL_DELIVERY=resend requires EMAIL_API_KEY in the environment"
            )
        return ResendSender()

    raise RuntimeError(f"Unknown EMAIL_DELIVERY value: {delivery!r}")
