"""Explicitly started worker. No API calls on import or by default."""

import argparse
import os
import time

from app.services.ai_grading.limits import parse_start_at
from app.services.ai_grading.provider import ProviderConfig


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--run", action="store_true", help="Explicitly start the worker"
    )
    parser.add_argument(
        "--once", action="store_true", help="Process at most one answer"
    )
    args = parser.parse_args()
    if not args.run:
        print("AI worker not started. Explicit --run and configuration are required.")
        return 0
    config = ProviderConfig.from_env()
    if not config.enabled or not config.api_key.strip():
        print("AI worker disabled or credentials unavailable.")
        return 0
    try:
        start_at = parse_start_at(os.environ.get("AI_SHORT_ANSWER_START_AT", ""))
    except ValueError:
        print("AI worker requires a valid UTC activation timestamp.")
        return 2

    from app.db.session import engine
    from app.services.ai_grading.worker import tick

    while True:
        try:
            outcome = tick(engine, config=config, start_at=start_at)
        except Exception:  # noqa: BLE001 - never print SQL, payloads or credentials
            print(
                "AI worker stopped after an internal failure; manual grading remains."
            )
            return 1
        if args.once:
            print(f"AI worker outcome: {outcome}")
            return 0
        if outcome == "disabled":
            return 0
        time.sleep(5 if outcome in {"idle", "busy", "delayed"} else 1)


if __name__ == "__main__":
    raise SystemExit(main())
