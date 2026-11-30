"""Safety guards for the read-only browser-test support command; no DB needed."""

from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy.engine import make_url

from scripts.answer_journal_e2e_support import require_fixture, require_local_url


@pytest.mark.parametrize("host", ["localhost", "127.0.0.1", "[::1]"])
def test_explicit_local_postgres_is_allowed(host):
    require_local_url(make_url(f"postgresql://test@{host}/jhep_test"))


@pytest.mark.parametrize(
    "url",
    [
        "postgresql://test@db.example.test/jhep_test",
        "postgresql://test@localhost/jhep_PRODUCTION",
        "postgresql://test@localhost/",
        "postgresql:///jhep_test",
        "sqlite:///local.db",
    ],
)
def test_unsafe_database_is_rejected(url):
    with pytest.raises(RuntimeError):
        require_local_url(make_url(url))


def fixture_rows():
    learner = SimpleNamespace(id=uuid4(), email="jhep105-e2e-abc@example.test")
    certification = SimpleNamespace(id=uuid4(), code="JHEP105-E2E-IMMEDIATE-ABC")
    attempt = SimpleNamespace(user_id=learner.id, certification_id=certification.id)
    return attempt, learner, certification


def test_matching_fixture_is_allowed():
    require_fixture(*fixture_rows())


@pytest.mark.parametrize("missing", [0, 1, 2])
def test_missing_fixture_rows_are_rejected(missing):
    rows = list(fixture_rows())
    rows[missing] = None
    with pytest.raises(RuntimeError):
        require_fixture(*rows)


@pytest.mark.parametrize(
    ("row", "attribute", "value"),
    [
        (0, "user_id", "foreign"),
        (0, "certification_id", "foreign"),
        (1, "email", "real-user@example.test"),
        (1, "email", "jhep105-e2e-abc@example.com"),
        (2, "code", "CS-100"),
    ],
)
def test_non_fixture_context_is_rejected(row, attribute, value):
    rows = fixture_rows()
    setattr(rows[row], attribute, value)
    with pytest.raises(RuntimeError):
        require_fixture(*rows)
