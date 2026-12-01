"""Fast, database-free tests for the audit privacy and event contracts."""

from datetime import UTC, date, datetime, timedelta, timezone
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.audit_log import (
    AuditAction,
    AuditEventInput,
    AuditLogItem,
    AuditLogQuery,
    AuditOutcome,
    AuditResultCode,
    AuditTargetType,
)


def event_values(**overrides):
    values = {
        "action": AuditAction.ACCOUNT_ROLE_CHANGED,
        "actor_id": uuid4(),
        "target_type": AuditTargetType.ACCOUNT,
        "target_id": uuid4(),
        "outcome": AuditOutcome.SUCCESS,
        "result_code": AuditResultCode.COMPLETED,
    }
    values.update(overrides)
    return values


@pytest.mark.parametrize("action", list(AuditAction))
def test_supported_actions_have_closed_target_types(action):
    if action == AuditAction.ACCOUNT_ROLE_CHANGED:
        target_type = "account"
    elif action in (AuditAction.IMPORT_COMMITTED, AuditAction.IMPORT_PUBLISHED):
        target_type = "import_batch"
    else:
        target_type = "question"
    event = AuditEventInput(**event_values(action=action, target_type=target_type))
    assert event.action == action
    assert event.occurred_at.utcoffset() == timedelta(0)


@pytest.mark.parametrize(
    "field",
    ["password", "token", "email", "answers", "body", "metadata", "note", "exception"],
)
def test_arbitrary_or_sensitive_payload_fields_are_rejected(field):
    with pytest.raises(ValidationError):
        AuditEventInput(**event_values(**{field: "private-sentinel"}))


@pytest.mark.parametrize(
    "result_code",
    [
        "unauthenticated",
        "forbidden",
        "validation_failed",
        "not_found",
        "conflict",
        "operation_failed",
    ],
)
def test_failure_can_record_unknown_actor_and_target(result_code):
    event = AuditEventInput(
        **event_values(
            outcome="failure", result_code=result_code, actor_id=None, target_id=None
        )
    )
    assert event.outcome == AuditOutcome.FAILURE


@pytest.mark.parametrize("result_code", ["completed", "unchanged"])
def test_success_and_no_change_are_distinguishable(result_code):
    assert (
        AuditEventInput(**event_values(result_code=result_code)).result_code
        == result_code
    )


@pytest.mark.parametrize(
    "overrides",
    [
        {"action": "question.created"},
        {"target_type": "question"},
        {"actor_id": None},
        {"target_id": None},
        {"outcome": "failure"},
        {"result_code": "forbidden"},
        {"action": "password.reset"},
        {"result_code": "raw error: private-sentinel"},
        {"actor_id": "not-a-uuid"},
    ],
)
def test_invalid_event_combinations_are_rejected(overrides):
    with pytest.raises(ValidationError):
        AuditEventInput(**event_values(**overrides))


def test_event_ids_are_unique_and_server_generated():
    first = AuditEventInput(**event_values())
    second = AuditEventInput(**event_values())
    assert first.id != second.id


def test_event_is_frozen():
    event = AuditEventInput(**event_values())
    with pytest.raises(ValidationError):
        event.result_code = AuditResultCode.UNCHANGED


def test_naive_input_timestamp_is_rejected():
    with pytest.raises(ValidationError):
        AuditEventInput(**event_values(occurred_at=datetime(2026, 11, 28)))


def test_offset_timestamp_is_normalized_to_utc():
    source = datetime(2026, 11, 28, 20, 0, tzinfo=timezone(timedelta(hours=-6)))
    event = AuditEventInput(**event_values(occurred_at=source))
    assert event.occurred_at == datetime(2026, 11, 29, 2, 0, tzinfo=UTC)


def test_sqlite_naive_output_is_rendered_as_utc():
    event = AuditEventInput(**event_values())
    values = event.model_dump()
    values["occurred_at"] = datetime(2026, 11, 28, 12, 30)
    item = AuditLogItem.model_validate(values)
    assert item.model_dump(mode="json")["occurred_at"].endswith("Z")


def test_serialized_fields_are_an_explicit_allowlist():
    event = AuditEventInput(**event_values())
    assert set(event.model_dump()) == {
        "id",
        "occurred_at",
        "action",
        "actor_id",
        "target_type",
        "target_id",
        "outcome",
        "result_code",
    }


@pytest.mark.parametrize(
    "values",
    [
        {"limit": 0},
        {"limit": 101},
        {"offset": -1},
        {"actor_id": "invalid"},
        {"action": "unknown"},
        {"outcome": "unknown"},
        {"date_from": "invalid"},
        {"date_from": "2026-11-29", "date_to": "2026-11-28"},
        {"unexpected": "field"},
    ],
)
def test_invalid_filters_are_rejected(values):
    with pytest.raises(ValidationError):
        AuditLogQuery(**values)


def test_same_date_range_is_valid_and_inclusive():
    query = AuditLogQuery(date_from="2026-11-28", date_to="2026-11-28")
    assert query.date_from == query.date_to == date(2026, 11, 28)


def test_default_page_is_bounded():
    query = AuditLogQuery()
    assert (query.limit, query.offset) == (25, 0)
