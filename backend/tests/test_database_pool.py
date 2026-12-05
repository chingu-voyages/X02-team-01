"""JHEP-248: PostgreSQL connection pool lifecycle and exhaustion."""

import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from threading import Barrier

import pytest
from sqlalchemy import text
from sqlalchemy.exc import TimeoutError

from app.core.config import settings
from app.db import session as db_session


@pytest.fixture
def pool_engine(request, monkeypatch):
    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("PostgreSQL integration tests are opt-in")

    url = settings.database_url

    if (
        url.host not in ("127.0.0.1", "localhost")
        or not url.database
        or "prod" in url.database.lower()
    ):
        pytest.fail("Refusing to test against a remote or production database")

    size, overflow, timeout = getattr(request, "param", (1, 0, 0.25))

    config = settings.model_copy(
        update={
            "db_pool_size": size,
            "db_max_overflow": overflow,
            "db_pool_timeout": timeout,
        }
    )

    engine = db_session.create_db_engine(config)

    monkeypatch.setattr(db_session, "engine", engine)

    try:
        yield engine
    finally:
        engine.dispose()


def test_pool_exhaustion_times_out_and_recovers(pool_engine):
    engine = pool_engine

    assert engine.pool.size() == 1
    assert engine.pool.timeout() == 0.25

    with engine.connect() as first:
        backend_pid = first.scalar(text("SELECT pg_backend_pid()"))

        assert engine.pool.checkedout() == 1

        with pytest.raises(TimeoutError):
            with engine.connect():
                pytest.fail("Pool exceeded its configured limit")

        assert engine.pool.checkedout() == 1

    assert engine.pool.checkedout() == 0

    with engine.connect() as recovered:
        assert recovered.scalar(text("SELECT pg_backend_pid()")) == backend_pid

        assert recovered.scalar(text("SELECT 1")) == 1

    assert engine.pool.checkedout() == 0


def test_session_exception_rolls_back_and_releases_connection(
    pool_engine,
):
    engine = pool_engine
    session_scope = contextmanager(db_session.get_session)

    # Connection-local table; never modifies application data.
    with engine.begin() as connection:
        connection.execute(text("CREATE TEMP TABLE jhep248_pool_probe (value integer)"))

    with pytest.raises(RuntimeError, match="simulated failure"):
        with session_scope() as session:
            session.execute(text("INSERT INTO jhep248_pool_probe VALUES (1)"))

            assert session.scalar(text("SELECT count(*) FROM jhep248_pool_probe")) == 1

            raise RuntimeError("simulated failure")

    assert engine.pool.checkedout() == 0

    with session_scope() as session:
        assert session.scalar(text("SELECT count(*) FROM jhep248_pool_probe")) == 0

    assert engine.pool.checkedout() == 0


def test_database_error_does_not_poison_next_session(pool_engine):
    from sqlalchemy.exc import DBAPIError

    engine = pool_engine
    session_scope = contextmanager(db_session.get_session)

    with pytest.raises(DBAPIError):
        with session_scope() as session:
            session.execute(text("SELECT 1 / 0"))

    assert engine.pool.checkedout() == 0

    with session_scope() as session:
        assert session.scalar(text("SELECT 1")) == 1

    assert engine.pool.checkedout() == 0


@pytest.mark.parametrize(
    "pool_engine",
    [(2, 1, 5)],
    indirect=True,
)
def test_concurrent_sessions_release_overflow_connections(
    pool_engine,
):
    engine = pool_engine
    session_scope = contextmanager(db_session.get_session)

    # Three workers must acquire connections simultaneously.
    barrier = Barrier(3, timeout=10)

    def request():
        with session_scope() as session:
            pid = session.scalar(text("SELECT pg_backend_pid()"))

            barrier.wait()

            assert engine.pool.checkedout() == 3

            # Hold all three connections until every worker
            # has verified the pool's checked-out count.
            barrier.wait()

            return pid

    with ThreadPoolExecutor(max_workers=3) as executor:
        for _ in range(4):
            pids = list(executor.map(lambda _: request(), range(3)))

            assert len(set(pids)) == 3
            assert engine.pool.checkedout() == 0
            assert engine.pool.checkedin() == 2
            assert engine.pool.overflow() == 0


@pytest.mark.parametrize(
    "pool_engine",
    [(2, 0, 5)],
    indirect=True,
)
def test_transaction_lock_timeout_rolls_back_and_recovers(
    pool_engine,
):
    from uuid import uuid4

    from sqlalchemy.exc import DBAPIError

    engine = pool_engine
    session_scope = contextmanager(db_session.get_session)

    lock_key = uuid4().int % (2**63)

    acquire = text("SELECT pg_advisory_xact_lock(:key)")
    try_acquire = text("SELECT pg_try_advisory_xact_lock(:key)")
    params = {"key": lock_key}

    with engine.begin() as holder:
        holder.execute(acquire, params)

        with pytest.raises(DBAPIError) as error:
            with session_scope() as session:
                session.execute(text("SET LOCAL lock_timeout = '200ms'"))

                session.execute(acquire, params)

        # PostgreSQL lock_not_available.
        assert error.value.orig.sqlstate == "55P03"

        # The failed session returned its connection.
        assert engine.pool.checkedout() == 1

        with session_scope() as session:
            assert session.scalar(text("SELECT 1")) == 1

            assert session.scalar(try_acquire, params) is False

        assert engine.pool.checkedout() == 1

    # Transaction-scoped advisory lock released on commit.
    assert engine.pool.checkedout() == 0

    with session_scope() as session:
        assert session.scalar(try_acquire, params) is True

    assert engine.pool.checkedout() == 0

    # Closing the uncommitted session also releases the lock.
    with engine.begin() as connection:
        assert connection.scalar(try_acquire, params) is True

    assert engine.pool.checkedout() == 0
