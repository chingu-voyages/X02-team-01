"""JHEP-235: atomic admission and cleanup of authentication capacity."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

from app.services.auth_throttle_service import AuthenticationThrottle


def test_reservation_releases_capacity_on_exception():
    throttle = AuthenticationThrottle(max_failures=1)
    with pytest.raises(RuntimeError, match="injected"):
        with throttle.reserve("account", "ip") as remaining:
            assert remaining == 0
            with throttle.reserve("other", "ip") as blocked:
                assert blocked > 0
            raise RuntimeError("injected")
    with throttle.reserve("account", "ip") as remaining:
        assert remaining == 0


def test_rejected_reservation_does_not_leak_other_key():
    throttle = AuthenticationThrottle(max_failures=1)
    with throttle.reserve("ip") as remaining:
        assert remaining == 0
        with throttle.reserve("account", "ip") as blocked:
            assert blocked > 0
        with throttle.reserve("account") as independent:
            assert independent == 0


def test_pending_attempts_share_failure_budget_and_success_releases_slot():
    throttle = AuthenticationThrottle(max_failures=2)
    throttle.record_failure("account")
    with throttle.reserve("account") as remaining:
        assert remaining == 0
        with throttle.reserve("account") as blocked:
            assert blocked > 0
        throttle.reset("account")
    with throttle.reserve("account") as remaining:
        assert remaining == 0


def test_concurrent_request_admission_counts_both_keys_atomically():
    throttle = AuthenticationThrottle(max_failures=1)
    barrier = Barrier(2)

    def admit(key):
        barrier.wait(timeout=5)
        return throttle.consume(key, "shared-ip")

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(admit, "account-a")
        second = workers.submit(admit, "account-b")
        outcomes = [first.result(timeout=5), second.result(timeout=5)]
    assert sum(result == 0 for result in outcomes) == 1
    assert throttle.check("shared-ip") > 0
    rejected = "account-a" if outcomes[0] else "account-b"
    assert throttle.check(rejected) == 0


def test_cooldown_expiry_allows_next_attempt_even_with_recent_failures(monkeypatch):
    throttle = AuthenticationThrottle(max_failures=1, base_cooldown=1)
    throttle.record_failure("account", now=1000.0)
    monkeypatch.setattr("app.services.auth_throttle_service.time.time", lambda: 1002.0)
    with throttle.reserve("account") as remaining:
        assert remaining == 0
