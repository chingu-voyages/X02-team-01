"""Pure dispatch-policy tests, with no database or provider requests."""

from datetime import UTC, datetime

import pytest

from app.services.ai_grading.limits import (
    MONTHLY_BUDGET_MICRO_USD,
    RESERVATION_MICRO_USD,
    dispatch_decision,
    parse_start_at,
    utc_windows,
)

NOW = datetime(2026, 12, 10, 12, tzinfo=UTC)


def decision(**overrides):
    return dispatch_decision(
        **{
            "now": NOW,
            "minute_count": 0,
            "daily_count": 0,
            "learner_count": 0,
            "monthly_reserved": 0,
            **overrides,
        }
    )


@pytest.mark.parametrize(
    ("overrides", "expected"),
    [
        ({}, "allow"),
        ({"minute_count": 9}, "allow"),
        ({"minute_count": 10}, "delay"),
        ({"daily_count": 999}, "allow"),
        ({"daily_count": 1000}, "skip"),
        ({"learner_count": 99}, "allow"),
        ({"learner_count": 100}, "skip"),
        (
            {"monthly_reserved": MONTHLY_BUDGET_MICRO_USD - RESERVATION_MICRO_USD},
            "allow",
        ),
        (
            {"monthly_reserved": MONTHLY_BUDGET_MICRO_USD - RESERVATION_MICRO_USD + 1},
            "skip",
        ),
        ({"now": datetime(2026, 12, 31, 23, 59, tzinfo=UTC)}, "delay"),
        ({"now": datetime(2027, 1, 1, tzinfo=UTC)}, "allow"),
    ],
)
def test_dispatch_limits(overrides, expected):
    assert decision(**overrides) == expected


@pytest.mark.parametrize(
    "value", ["", "2026-12-01", "2026-12-01T00:00:00-06:00", "bad"]
)
def test_invalid_activation_timestamp(value):
    with pytest.raises(ValueError):
        parse_start_at(value)


def test_activation_and_month_rollover():
    assert parse_start_at("2026-12-10T12:00:00Z") == NOW
    minute, day, month, next_month = utc_windows(NOW)
    assert minute == datetime(2026, 12, 10, 11, 59, tzinfo=UTC)
    assert day == datetime(2026, 12, 10, tzinfo=UTC)
    assert month == datetime(2026, 12, 1, tzinfo=UTC)
    assert next_month == datetime(2027, 1, 1, tzinfo=UTC)
    assert RESERVATION_MICRO_USD == 1175
