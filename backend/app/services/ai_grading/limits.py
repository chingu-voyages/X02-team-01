"""Pure conservative dispatch policy. Amounts are integer micro-US dollars."""

from datetime import UTC, datetime, timedelta

# 10,000 input tokens @ $0.10/M plus 350 output @ $0.50/M.
# Reserve this entire amount even for a failed or interrupted request.
INPUT_TOKEN_ALLOWANCE = 10_000
RESERVATION_MICRO_USD = 1_175
MONTHLY_BUDGET_MICRO_USD = 5_000_000
GLOBAL_DAILY_LIMIT = 1_000
LEARNER_DAILY_LIMIT = 100
MINUTE_LIMIT = 10
# Avoid dispatch near the UTC month boundary (provider accounting can differ).
BOUNDARY_GUARD = timedelta(minutes=2)


def parse_start_at(value: str) -> datetime:
    """Require an explicit aware UTC activation watermark; never backfill by default."""
    stamp = datetime.fromisoformat(value)
    if stamp.tzinfo is None or stamp.utcoffset() != timedelta(0):
        raise ValueError("AI_SHORT_ANSWER_START_AT must be an explicit UTC timestamp")
    return stamp.astimezone(UTC)


def utc_windows(now: datetime) -> tuple[datetime, datetime, datetime, datetime]:
    now = now.astimezone(UTC)
    day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month = day.replace(day=1)
    next_month = (month + timedelta(days=32)).replace(day=1)
    return now - timedelta(minutes=1), day, month, next_month


def dispatch_decision(
    *,
    now: datetime,
    minute_count: int,
    daily_count: int,
    learner_count: int,
    monthly_reserved: int,
) -> str:
    """Return allow, delay (global pacing), or skip (manual review)."""
    _, _, _, next_month = utc_windows(now)
    if minute_count >= MINUTE_LIMIT or next_month - now <= BOUNDARY_GUARD:
        return "delay"
    if (
        daily_count >= GLOBAL_DAILY_LIMIT
        or learner_count >= LEARNER_DAILY_LIMIT
        or monthly_reserved + RESERVATION_MICRO_USD > MONTHLY_BUDGET_MICRO_USD
    ):
        return "skip"
    return "allow"
