"""Fast contract/transaction tests using real SQLAlchemy and isolated SQLite.

The event writer is replaced at its I/O boundary, not the transaction manager.
Full SQLModel/domain integration is covered separately in test_audit_action_api.py.
"""

from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
import sqlalchemy as sa
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from app.schemas.audit_log import AuditOutcome, AuditResultCode
from app.services import audit_action_service as service


class Base(DeclarativeBase):
    pass


class TransactionItem(Base):
    __tablename__ = "transaction_test_items"
    id: Mapped[UUID] = mapped_column(sa.Uuid(), primary_key=True)
    value: Mapped[str] = mapped_column(sa.String(100))


class TransactionEvent(Base):
    __tablename__ = "transaction_test_audit"
    id: Mapped[UUID] = mapped_column(sa.Uuid(), primary_key=True)
    action: Mapped[str] = mapped_column(sa.String(40))
    actor_id: Mapped[UUID | None] = mapped_column(sa.Uuid(), nullable=True)
    target_id: Mapped[UUID | None] = mapped_column(sa.Uuid(), nullable=True)
    target_type: Mapped[str] = mapped_column(sa.String(16))
    outcome: Mapped[str] = mapped_column(sa.String(10))
    result_code: Mapped[str] = mapped_column(sa.String(24))
    occurred_at = mapped_column(sa.DateTime(timezone=True), nullable=False)


@pytest.fixture
def transaction_engine(tmp_path, monkeypatch):
    engine = sa.create_engine(f"sqlite:///{tmp_path / 'transaction-tests.sqlite'}")
    Base.metadata.create_all(engine)

    def write(session, record):
        session.add(TransactionEvent(**record.model_dump()))
        session.flush()

    monkeypatch.setattr(service, "write_record", write)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture
def transaction_session(transaction_engine):
    with Session(transaction_engine) as session:
        yield session


def attempt(endpoint="change_account_role", *, target_id=None):
    return service.AuditAttempt(
        service.ACTION_SPECS[endpoint], actor_id=uuid4(), target_id=target_id
    )


def role_result(target_id, *, unchanged=False):
    return SimpleNamespace(
        user=SimpleNamespace(id=target_id),
        role_before="learner",
        role_after="learner" if unchanged else "contributor",
    )


def count(engine, model):
    with engine.connect() as connection:
        return connection.scalar(sa.select(sa.func.count()).select_from(model))


@pytest.mark.parametrize(
    ("value", "expected"),
    [(None, None), ("not-a-uuid", None), (3, None), ({"id": "secret"}, None)],
)
def test_uuid_parser_does_not_preserve_raw_values(value, expected):
    assert service.safe_uuid(value) == expected


def test_uuid_parser_accepts_only_valid_ids():
    value = uuid4()
    assert service.safe_uuid(value) == value
    assert service.safe_uuid(str(value)) == value


@pytest.mark.parametrize(
    ("status", "code"),
    [
        (401, "unauthenticated"),
        (403, "forbidden"),
        (404, "not_found"),
        (409, "conflict"),
        (400, "validation_failed"),
        (422, "validation_failed"),
        (500, "operation_failed"),
        (503, "operation_failed"),
    ],
)
def test_status_mapping_uses_fixed_codes(status, code):
    assert service.result_code_for_status(status) == code


@pytest.mark.parametrize("endpoint", service.ACTION_SPECS)
def test_attempt_contract_is_content_free_and_utc(endpoint):
    current = attempt(endpoint, target_id=uuid4())
    record = current.record(AuditOutcome.SUCCESS, AuditResultCode.COMPLETED)
    assert record.occurred_at.utcoffset().total_seconds() == 0
    assert set(record.model_dump()) == {
        "id",
        "occurred_at",
        "action",
        "actor_id",
        "target_type",
        "target_id",
        "outcome",
        "result_code",
    }


def test_inner_service_commits_are_not_durable_until_audit(
    transaction_session, transaction_engine
):
    current = attempt(target_id=uuid4())

    def change(work):
        work.add(TransactionItem(id=current.target_id, value="first"))
        work.commit()
        assert count(transaction_engine, TransactionItem) == 0
        row = work.get(TransactionItem, current.target_id)
        row.value = "second"
        work.commit()
        assert count(transaction_engine, TransactionItem) == 0
        return role_result(current.target_id)

    service.execute_audited_action(transaction_session, current, change)
    assert current.committed
    assert count(transaction_engine, TransactionItem) == 1
    assert count(transaction_engine, TransactionEvent) == 1
    row = transaction_session.get(TransactionEvent, current.id)
    assert row.outcome == "success"
    assert row.target_id == current.target_id


def test_failure_after_inner_commit_rolls_back_business_then_records_failure(
    transaction_session, transaction_engine
):
    current = attempt(target_id=uuid4())

    def change(work):
        work.add(TransactionItem(id=current.target_id, value="private answer"))
        work.commit()
        raise ValueError("private answer must never enter audit")

    with pytest.raises(ValueError):
        service.execute_audited_action(transaction_session, current, change)
    assert count(transaction_engine, TransactionItem) == 0
    assert count(transaction_engine, TransactionEvent) == 0
    service.record_failed_attempt(
        transaction_session, current, AuditResultCode.CONFLICT
    )
    event = transaction_session.get(TransactionEvent, current.id)
    assert event.outcome == "failure"
    assert event.result_code == "conflict"
    assert count(transaction_engine, TransactionEvent) == 1


def test_failed_success_write_rolls_back_both_and_can_record_failed_attempt(
    transaction_session, transaction_engine, monkeypatch
):
    current = attempt(target_id=uuid4())
    original = service.write_record

    def unavailable(session, record):
        if record.outcome == "success":
            raise service.AuditUnavailableError("unavailable")
        original(session, record)

    monkeypatch.setattr(service, "write_record", unavailable)

    def change(work):
        work.add(TransactionItem(id=current.target_id, value="contributor"))
        work.commit()
        return role_result(current.target_id)

    with pytest.raises(service.AuditUnavailableError):
        service.execute_audited_action(transaction_session, current, change)
    assert count(transaction_engine, TransactionItem) == 0
    service.record_failed_attempt(
        transaction_session, current, AuditResultCode.OPERATION_FAILED
    )
    assert transaction_session.get(TransactionEvent, current.id).outcome == "failure"


@pytest.mark.parametrize("endpoint", ["change_account_role", "retire_managed_question"])
def test_no_change_attempt_still_records_once(transaction_session, endpoint):
    current = attempt(endpoint, target_id=uuid4())
    result = (
        role_result(current.target_id, unchanged=True)
        if endpoint == "change_account_role"
        else SimpleNamespace(question_id=current.target_id, already_retired=True)
    )
    service.execute_audited_action(transaction_session, current, lambda work: result)
    assert (
        transaction_session.get(TransactionEvent, current.id).result_code == "unchanged"
    )
    service.record_failed_attempt(
        transaction_session, current, AuditResultCode.OPERATION_FAILED
    )
    assert (
        transaction_session.scalar(sa.select(sa.func.count(TransactionEvent.id))) == 1
    )


def test_create_resolves_target_from_server_result(transaction_session):
    current = attempt("create_draft_question")
    target = uuid4()

    def create(work):
        work.add(TransactionItem(id=target, value="question"))
        work.commit()
        return SimpleNamespace(question_id=target)

    service.execute_audited_action(transaction_session, current, create)
    assert transaction_session.get(TransactionEvent, current.id).target_id == target


def test_failed_create_does_not_claim_a_rolled_back_target(
    transaction_session, monkeypatch
):
    current = attempt("create_draft_question")
    target = uuid4()

    def fail_writer(session, record):
        raise service.AuditUnavailableError("unavailable")

    monkeypatch.setattr(service, "write_record", fail_writer)
    with pytest.raises(service.AuditUnavailableError):
        service.execute_audited_action(
            transaction_session,
            current,
            lambda work: SimpleNamespace(question_id=target),
        )
    assert current.target_id is None


def test_mismatched_result_target_is_rolled_back(
    transaction_session, transaction_engine
):
    current = attempt(target_id=uuid4())

    def change(work):
        work.add(TransactionItem(id=current.target_id, value="contributor"))
        work.commit()
        return role_result(uuid4())

    with pytest.raises(service.AuditUnavailableError, match="target"):
        service.execute_audited_action(transaction_session, current, change)
    assert count(transaction_engine, TransactionItem) == 0


@pytest.mark.filterwarnings(
    "error:transaction already deassociated from connection:sqlalchemy.exc.SAWarning"
)
def test_rollback_then_new_commit_cannot_escape_atomic_boundary(
    transaction_session, transaction_engine
):
    current = attempt(target_id=uuid4())

    def invalid_workflow(work):
        work.add(TransactionItem(id=current.target_id, value="first"))
        work.flush()
        work.rollback()
        work.add(TransactionItem(id=uuid4(), value="escape"))
        work.flush()
        work.commit()
        return role_result(current.target_id)

    with pytest.raises(service.AuditUnavailableError, match="interrupted"):
        service.execute_audited_action(transaction_session, current, invalid_workflow)
    assert count(transaction_engine, TransactionItem) == 0
    assert count(transaction_engine, TransactionEvent) == 0
    assert not transaction_session.in_transaction()
    assert not current.commit_attempted

    service.record_failed_attempt(
        transaction_session,
        current,
        AuditResultCode.OPERATION_FAILED,
    )

    assert current.failure_recorded
    assert count(transaction_engine, TransactionItem) == 0
    assert count(transaction_engine, TransactionEvent) == 1

    recorded = transaction_session.get(TransactionEvent, current.id)
    assert recorded.outcome == "failure"
    assert recorded.result_code == "operation_failed"


@pytest.mark.parametrize("lost_ack", [False, True])
def test_commit_uncertainty_never_fabricates_failure_or_claims_no_change(
    transaction_session, transaction_engine, monkeypatch, lost_ack, caplog
):
    current = attempt(target_id=uuid4())
    actual_commit = transaction_session.commit

    def unreliable_commit():
        if lost_ack:
            actual_commit()
        raise OSError("credential and SQL parameter must not escape")

    monkeypatch.setattr(transaction_session, "commit", unreliable_commit)

    def change(work):
        work.add(TransactionItem(id=current.target_id, value="contributor"))
        work.commit()
        return role_result(current.target_id)

    with pytest.raises(service.AuditCommitUncertainError) as error:
        service.execute_audited_action(transaction_session, current, change)
    assert "credential" not in str(error.value)
    assert "Audited action commit outcome is uncertain" in caplog.text
    assert "credential and SQL parameter" not in caplog.text
    assert all(
        record.exc_info is None
        for record in caplog.records
        if record.name.startswith("app.services.")
    )
    assert current.commit_attempted
    service.record_failed_attempt(
        transaction_session, current, AuditResultCode.OPERATION_FAILED
    )
    assert count(transaction_engine, TransactionItem) == int(lost_ack)
    assert count(transaction_engine, TransactionEvent) == int(lost_ack)
    if lost_ack:
        assert (
            transaction_session.get(TransactionEvent, current.id).outcome == "success"
        )


def test_failure_writer_unavailable_is_not_silently_ignored(
    transaction_session, monkeypatch, caplog
):
    current = attempt(target_id=uuid4())

    def broken(session, record):
        raise RuntimeError("password=secret")

    monkeypatch.setattr(service, "write_record", broken)
    with pytest.raises(service.AuditUnavailableError) as error:
        service.record_failed_attempt(
            transaction_session, current, AuditResultCode.FORBIDDEN
        )
    assert "secret" not in str(error.value)
    assert "Required audit failure recording is unavailable" in caplog.text
    assert "password=secret" not in caplog.text
    assert all(
        record.exc_info is None
        for record in caplog.records
        if record.name.startswith("app.services.")
    )
    assert not current.failure_recorded


def test_double_failure_recording_reuses_attempt_without_duplicate(transaction_session):
    current = attempt(target_id=uuid4())
    for _ in range(2):
        service.record_failed_attempt(
            transaction_session, current, AuditResultCode.VALIDATION_FAILED
        )
    assert (
        transaction_session.scalar(sa.select(sa.func.count(TransactionEvent.id))) == 1
    )


def test_missing_identity_cannot_execute_operation(transaction_session):
    current = attempt(target_id=uuid4())
    current.actor_id = None
    with pytest.raises(service.AuditUnavailableError):
        service.execute_audited_action(
            transaction_session, current, lambda work: pytest.fail("must not execute")
        )


def test_pending_parent_writes_cannot_be_committed_incidentally(transaction_session):
    current = attempt(target_id=uuid4())
    transaction_session.add(TransactionItem(id=uuid4(), value="unrelated"))
    with pytest.raises(service.AuditUnavailableError, match="pending"):
        service.execute_audited_action(
            transaction_session, current, lambda work: pytest.fail("must not execute")
        )
    transaction_session.rollback()


def test_attempt_cannot_be_reexecuted(transaction_session):
    current = attempt(target_id=uuid4())
    service.execute_audited_action(
        transaction_session, current, lambda work: role_result(current.target_id)
    )
    with pytest.raises(service.AuditUnavailableError, match="twice"):
        service.execute_audited_action(
            transaction_session, current, lambda work: role_result(current.target_id)
        )


def test_parallel_attempts_have_distinct_events_and_actors(transaction_engine):
    attempts = [attempt(target_id=uuid4()) for _ in range(4)]

    def worker(current):
        with Session(transaction_engine) as session:

            def change(work):
                work.add(TransactionItem(id=current.target_id, value="contributor"))
                work.commit()
                return role_result(current.target_id)

            service.execute_audited_action(session, current, change)

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(worker, attempts))
    with Session(transaction_engine) as session:
        events = session.scalars(sa.select(TransactionEvent)).all()
    assert {(row.id, row.actor_id) for row in events} == {
        (current.id, current.actor_id) for current in attempts
    }
    assert count(transaction_engine, TransactionItem) == 4
