"""Regression coverage for asynchronous API admission control."""

import asyncio
from collections.abc import Iterator
from typing import Annotated

import anyio
import httpx
import pytest
from fastapi import APIRouter, Depends, FastAPI
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection
from sqlalchemy.pool import QueuePool

from app.core import request_admission


def test_concurrent_requests_do_not_exhaust_pool(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(request_admission.settings, "db_pool_size", 2)
    monkeypatch.setattr(request_admission.settings, "db_max_overflow", 0)

    engine = create_engine(
        "sqlite://",
        poolclass=QueuePool,
        pool_size=2,
        max_overflow=0,
        pool_timeout=0.25,
        connect_args={"check_same_thread": False},
    )

    app = FastAPI()
    router = APIRouter()

    def get_connection() -> Iterator[Connection]:
        with engine.connect() as connection:
            yield connection

    def authenticate(
        connection: Annotated[Connection, Depends(get_connection)],
    ) -> int:
        return connection.execute(text("SELECT 1")).scalar_one()

    @router.get("/catalog")
    def catalog(
        subject: Annotated[int, Depends(authenticate)],
        connection: Annotated[Connection, Depends(get_connection)],
    ):
        return {
            "subject": subject,
            "value": connection.execute(text("SELECT 1")).scalar_one(),
        }

    app.include_router(
        router,
        dependencies=[Depends(request_admission.admit_api_request)],
    )

    async def exercise():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
            timeout=10,
        ) as client:
            responses = await asyncio.gather(
                *(client.get("/catalog") for _ in range(100))
            )

            assert all(response.status_code == 200 for response in responses)

            assert all(
                response.json()
                == {
                    "subject": 1,
                    "value": 1,
                }
                for response in responses
            )

        assert engine.pool.checkedout() == 0

    try:
        anyio.run(exercise)
    finally:
        engine.dispose()


def test_overload_returns_503_and_recovers(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(request_admission.settings, "db_pool_size", 1)
    monkeypatch.setattr(request_admission.settings, "db_max_overflow", 0)
    monkeypatch.setattr(
        request_admission,
        "ADMISSION_TIMEOUT_SECONDS",
        0.05,
    )

    async def exercise():
        entered = anyio.Event()
        release = anyio.Event()

        app = FastAPI()

        @app.get(
            "/work",
            dependencies=[Depends(request_admission.admit_api_request)],
        )
        async def work():
            entered.set()
            await release.wait()
            return {"status": "ok"}

        @app.get("/health")
        async def health():
            return {"status": "ok"}

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
        ) as client:
            first = asyncio.create_task(client.get("/work"))

            try:
                await entered.wait()

                overloaded = await client.get("/work")

                assert overloaded.status_code == 503
                assert overloaded.json()["detail"]["code"] == "SERVER_BUSY"
                assert overloaded.headers["Retry-After"] == "1"

                healthy = await client.get("/health")
                assert healthy.status_code == 200

            finally:
                release.set()
                completed = await first

            assert completed.status_code == 200

            recovered = await client.get("/work")
            assert recovered.status_code == 200

    anyio.run(exercise)
