"""Prevent synchronous API workloads from exhausting database connections."""

from collections.abc import AsyncIterator

import anyio
from anyio.lowlevel import RunVar
from fastapi import HTTPException, status

from app.core.config import settings

ADMISSION_TIMEOUT_SECONDS = 5.0

_request_slots: RunVar[anyio.Semaphore] = RunVar("api_request_slots")


def request_capacity() -> int:
    """Derive a conservative per-process request capacity."""
    return min(
        settings.db_pool_size + settings.db_max_overflow,
        20,
    )


def get_request_slots() -> anyio.Semaphore:
    """Maintain one admission semaphore per asynchronous runtime."""
    slots = _request_slots.get(None)

    if slots is None:
        slots = anyio.Semaphore(request_capacity())
        _request_slots.set(slots)

    return slots


async def admit_api_request() -> AsyncIterator[None]:
    """Wait asynchronously before acquiring database-backed resources."""
    slots = get_request_slots()

    try:
        with anyio.fail_after(ADMISSION_TIMEOUT_SECONDS):
            await slots.acquire()
    except TimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "SERVER_BUSY",
                "message": (
                    "The server is temporarily busy. Please try again shortly."
                ),
            },
            headers={"Retry-After": "1"},
        ) from exc

    try:
        yield
    finally:
        slots.release()
