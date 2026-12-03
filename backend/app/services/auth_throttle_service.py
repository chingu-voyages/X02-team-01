"""Shared in-process rate limiting for authentication endpoints (AC1–AC5).

Design (Story 1, backend security hardening):

- Sliding-window counters keyed by authenticated actor identity: the
  lower-cased email for account-scoped limits and the request client IP
  for session-scoped limits. Both are enforced on login, so an attacker
  cannot bypass the account cooldown by rotating IPs from one machine
  and cannot farm accounts from one IP (AC2).
- ``max_failures`` consecutive failures start a cooldown that **doubles
  with each further failure** (60 s → 120 s → … capped at 15 minutes),
  satisfying AC1's escalation and AC5's time-bound requirement.
- A successful authentication resets the key's counters entirely (AC2).
- Responses are a generic 429 that never reveals whether the account
  exists (AC1/AC3).

The limiter is process-local. Request admission and in-flight reservations
are atomic within one process. Multiple API workers or instances require a
shared limiter that implements the same admission and reservation semantics.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field

MAX_FAILURES = 5
BASE_COOLDOWN_SECONDS = 60
COOLDOWN_CAP_SECONDS = 15 * 60
WINDOW_SECONDS = 5 * 60


class RateLimitExceededError(Exception):
    """AC1/AC3: a generic, enumeration-safe rejection."""


@dataclass
class _Entry:
    failures: list[float] = field(default_factory=list)
    cooldown_until: float = 0.0
    escalation: int = 0  # how many cooldowns have already been served


class AuthenticationThrottle:
    """Thread-safe sliding-window failure tracker."""

    def __init__(
        self,
        *,
        max_failures: int = MAX_FAILURES,
        base_cooldown: int = BASE_COOLDOWN_SECONDS,
        cap: int = COOLDOWN_CAP_SECONDS,
        window: int = WINDOW_SECONDS,
    ) -> None:
        self._max_failures = max_failures
        self._base_cooldown = base_cooldown
        self._cap = cap
        self._window = window
        self._entries: dict[str, _Entry] = {}
        self._pending: dict[str, int] = {}
        self._lock = threading.RLock()

    def _entry(self, key: str) -> _Entry:
        entry = self._entries.get(key)
        if entry is None:
            entry = _Entry()
            self._entries[key] = entry
        return entry

    def check(self, key: str, *, now: float | None = None) -> int:
        """Check whether ``key`` is cooling down.

        Returns the remaining cooldown seconds (0 when allowed).
        """
        now = time.time() if now is None else now
        with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                return 0

            # Age out failures older than the sliding window (AC5).
            entry.failures = [t for t in entry.failures if now - t <= self._window]
            if not entry.failures and now >= entry.cooldown_until:
                self._entries.pop(key, None)
                return 0

            if now < entry.cooldown_until:
                return int(entry.cooldown_until - now) + 1
            return 0

    def record_failure(self, key: str, *, now: float | None = None) -> int:
        """Register a failure; returns the resulting cooldown seconds."""
        now = time.time() if now is None else now
        with self._lock:
            entry = self._entry(key)
            entry.failures = [t for t in entry.failures if now - t <= self._window]
            entry.failures.append(now)

            if len(entry.failures) >= self._max_failures:
                entry.escalation += 1
                cooldown = min(
                    self._base_cooldown * (2 ** (entry.escalation - 1)),
                    self._cap,
                )
                entry.cooldown_until = now + cooldown
            else:
                cooldown = 0
            return cooldown

    def reset(self, key: str) -> None:
        """AC2: successful authentication clears the key's counters."""
        with self._lock:
            self._entries.pop(key, None)

    def consume(self, *keys: str) -> int:
        """Atomically check and count a request against every supplied key."""
        keys = tuple(dict.fromkeys(keys))
        with self._lock:
            now = time.time()
            remaining = max((self.check(key, now=now) for key in keys), default=0)
            if remaining:
                return remaining
            for key in keys:
                self.record_failure(key, now=now)
            return 0

    @contextmanager
    def reserve(self, *keys: str) -> Iterator[int]:
        """Reserve a potential failure slot until authentication finishes.

        Return a nonzero retry interval if a cooldown or in-flight attempt
        exhausts the budget. Never hold the mutex across database or hash work.
        """
        keys = tuple(dict.fromkeys(keys))
        with self._lock:
            now = time.time()
            remaining = max((self.check(key, now=now) for key in keys), default=0)
            if not remaining:
                for key in keys:
                    pending = self._pending.get(key, 0)
                    entry = self._entries.get(key)
                    failures = len(entry.failures) if entry is not None else 0
                    if pending and failures + pending >= self._max_failures:
                        remaining = 1
                        break
            if not remaining:
                for key in keys:
                    self._pending[key] = self._pending.get(key, 0) + 1
        try:
            yield remaining
        finally:
            if not remaining:
                with self._lock:
                    for key in keys:
                        pending = self._pending[key] - 1
                        if pending:
                            self._pending[key] = pending
                        else:
                            del self._pending[key]

    def reset_all(self) -> None:
        """Test hook: clear completed counters between test cases."""
        with self._lock:
            self._entries.clear()


# The module-level singleton shared by every endpoint that wraps it.
authentication_throttle = AuthenticationThrottle()
