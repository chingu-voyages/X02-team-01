"""Service unit tests; real persistence and ownership are covered separately."""

from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock
from uuid import uuid4

import pytest
from sqlalchemy.dialects import postgresql

from app.services import journal_service as module
from app.services.exam_service import ExamAttemptNotFoundError
from app.services.grading_service import AttemptNotSubmittedError
from app.services.journal_service import JournalService, SavedQuestionNotFoundError


def _case(status="submitted"):
    session = MagicMock()
    pin = SimpleNamespace(id=uuid4(), question_version_id=uuid4())
    attempt = SimpleNamespace(id=uuid4(), status=status)
    args = {
        "attempt_id": attempt.id,
        "question_version_id": pin.question_version_id,
        "learner_id": uuid4(),
    }
    return session, pin, attempt, args


@pytest.mark.parametrize("action", ["state", "save", "remove"])
def test_foreign_or_missing_pin_stops_before_any_write(action):
    session, _, _, args = _case()
    session.exec.return_value.first.return_value = None
    with pytest.raises(ExamAttemptNotFoundError):
        getattr(JournalService(session), action)(**args)
    session.execute.assert_not_called()
    session.commit.assert_not_called()


@pytest.mark.parametrize("action", ["state", "save", "remove"])
def test_active_attempt_stops_before_any_write(action):
    session, pin, attempt, args = _case("in_progress")
    session.exec.return_value.first.return_value = (pin, attempt)
    with pytest.raises(AttemptNotSubmittedError):
        getattr(JournalService(session), action)(**args)
    session.execute.assert_not_called()
    session.commit.assert_not_called()


def test_save_uses_atomic_conflict_handling_and_preserves_existing_timestamp():
    session, pin, attempt, args = _case()
    existing = SimpleNamespace(id=uuid4(), saved_at=datetime.now(UTC))
    session.exec.side_effect = [
        Mock(first=Mock(return_value=(pin, attempt))),
        Mock(first=Mock(return_value=existing)),
    ]
    state = JournalService(session).save(**args)
    statement = session.execute.call_args.args[0]
    sql = str(statement.compile(dialect=postgresql.dialect()))
    assert "ON CONFLICT (attempt_question_id) DO NOTHING" in sql
    assert "DO UPDATE" not in sql
    assert state.entry_id == existing.id
    assert state.saved_at == existing.saved_at
    session.commit.assert_called_once_with()
    session.add.assert_not_called()


def test_remove_only_targets_the_saved_questions_table():
    session, pin, attempt, args = _case()
    session.exec.return_value.first.return_value = (pin, attempt)
    JournalService(session).remove(**args)
    statement = session.execute.call_args.args[0]
    sql = str(statement.compile(dialect=postgresql.dialect()))
    assert sql.startswith("DELETE FROM saved_questions")
    assert "attempt_question_id" in sql
    session.commit.assert_called_once_with()


def test_read_reuses_shared_historical_review_without_writes(monkeypatch):
    session, pin, attempt, args = _case()
    entry_id = uuid4()
    session.exec.return_value.first.return_value = (object(), pin, attempt)
    delegate = Mock()
    factory = Mock(return_value=delegate)
    monkeypatch.setattr(module, "ExamQuestionReviewService", factory)
    result = JournalService(session).read(
        entry_id=entry_id, learner_id=args["learner_id"]
    )
    delegate.read.assert_called_once_with(**args)
    assert result is delegate.read.return_value
    session.execute.assert_not_called()
    session.commit.assert_not_called()
    session.flush.assert_not_called()


@pytest.mark.parametrize("action", ["read", "remove_entry"])
def test_unknown_entry_never_reads_review_or_writes(monkeypatch, action):
    session, _, _, args = _case()
    session.exec.return_value.first.return_value = None
    factory = Mock()
    monkeypatch.setattr(module, "ExamQuestionReviewService", factory)
    with pytest.raises(SavedQuestionNotFoundError):
        getattr(JournalService(session), action)(
            entry_id=uuid4(), learner_id=args["learner_id"]
        )
    factory.assert_not_called()
    session.execute.assert_not_called()
    session.commit.assert_not_called()


def test_source_names_prefer_attempt_snapshots_after_history_pr_is_merged():
    attempt = SimpleNamespace(
        exam_name_snapshot="Original exam", certification_name_snapshot="Original cert"
    )
    assert module._source_names(
        attempt,
        SimpleNamespace(name="Renamed exam"),
        SimpleNamespace(name="Renamed cert"),
    ) == ("Original exam", "Original cert")


def test_legacy_unknown_exam_does_not_guess_from_category():
    assert module._source_names(
        SimpleNamespace(), None, SimpleNamespace(name="Computer Science")
    ) == ("Practice exam", "Computer Science")


@pytest.mark.parametrize("limit,offset", [(0, 0), (101, 0), (20, -1)])
def test_invalid_service_pagination_never_queries(limit, offset):
    session = MagicMock()
    with pytest.raises(ValueError):
        JournalService(session).list_entries(
            learner_id=uuid4(), limit=limit, offset=offset
        )
    session.exec.assert_not_called()
