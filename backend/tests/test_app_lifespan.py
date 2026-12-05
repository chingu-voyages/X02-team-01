"""Regression tests for application startup behavior."""

import logging
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import email_delivery


def test_lifespan_validates_email_transport(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    factory = Mock(return_value=email_delivery.ConsoleSender())

    monkeypatch.setattr(email_delivery, "email_sender", factory)

    with caplog.at_level(logging.INFO, logger="app.main"):
        with TestClient(app) as client:
            factory.assert_called_once_with()

            response = client.get("/health")

            assert response.status_code == 200
            assert response.json() == {"status": "ok"}

    factory.assert_called_once_with()
    assert "Email transport ready" in caplog.text


def test_lifespan_preserves_startup_on_email_failure(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    factory = Mock(side_effect=RuntimeError("Invalid email configuration"))

    monkeypatch.setattr(email_delivery, "email_sender", factory)

    with caplog.at_level(logging.CRITICAL, logger="app.main"):
        with TestClient(app) as client:
            factory.assert_called_once_with()

            response = client.get("/health")

            assert response.status_code == 200
            assert response.json() == {"status": "ok"}

    assert "Email transport is MISCONFIGURED" in caplog.text
