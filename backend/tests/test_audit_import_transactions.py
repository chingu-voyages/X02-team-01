"""Pure SQLAlchemy transaction contracts for import-batch outcome mapping."""

from types import SimpleNamespace
from uuid import uuid4

import pytest
import sqlalchemy as sa
from test_audit_action_transactions import TransactionEvent, TransactionItem
from test_audit_action_transactions import transaction_engine as transaction_engine  # noqa: F401
from test_audit_action_transactions import transaction_session as transaction_session  # noqa: F401

from app.schemas.audit_log import AuditOutcome, AuditResultCode
from app.services import audit_action_service as audit_service


def batch_result(batch_id, *, already_imported=False, published_count=None):
    result = {"batch": SimpleNamespace(id=batch_id)}
    if published_count is None:
        result["already_imported"] = already_imported
    else:
        result["published_count"] = published_count
    return SimpleNamespace(**result)


def attempt(operation, batch_id):
    return audit_service.AuditAttempt(
        audit_service.ACTION_SPECS[operation],
        actor_id=uuid4(),
        target_id=batch_id,
    )


@pytest.mark.parametrize(
    ("operation", "value", "expected"),
    [
        ("commit_question_import", {"already_imported": False}, "completed"),
        ("commit_question_import", {"already_imported": True}, "unchanged"),
        ("publish_question_import", {"published_count": 2}, "completed"),
        ("publish_question_import", {"published_count": 0}, "unchanged"),
    ],
)
def test_batch_outcomes_are_saved_once(transaction_session, operation, value, expected):
    batch_id = uuid4()
    current = attempt(operation, batch_id)
    result = batch_result(batch_id, **value)
    returned = audit_service.execute_audited_action(
        transaction_session, current, lambda _session: result
    )
    assert returned is result
    record = transaction_session.get(TransactionEvent, current.id)
    assert record.action == current.spec.action
    assert record.target_type == "import_batch"
    assert record.target_id == batch_id
    assert record.result_code == expected
    assert record.outcome == "success"
    audit_service.record_failed_attempt(
        transaction_session, current, AuditResultCode.OPERATION_FAILED
    )
    assert (
        transaction_session.scalar(sa.select(sa.func.count(TransactionEvent.id))) == 1
    )


def test_import_service_commit_stays_transactional(
    transaction_session, transaction_engine
):
    batch_id = uuid4()
    current = attempt("commit_question_import", batch_id)

    def commit_inside_service(work):
        work.add(TransactionItem(id=batch_id, value="staged import"))
        work.commit()
        with sa.orm.Session(transaction_engine) as other:
            assert other.get(TransactionItem, batch_id) is None
        return batch_result(batch_id)

    audit_service.execute_audited_action(
        transaction_session, current, commit_inside_service
    )
    with sa.orm.Session(transaction_engine) as session:
        assert session.get(TransactionItem, batch_id) is not None
        assert session.get(TransactionEvent, current.id) is not None


def test_error_after_inner_commit_rolls_back_batch(
    transaction_session, transaction_engine
):
    batch_id = uuid4()
    current = attempt("commit_question_import", batch_id)

    def commit_then_fail(work):
        work.add(TransactionItem(id=batch_id, value="staged import"))
        work.commit()
        raise ValueError("private import contents must not reach audit")

    with pytest.raises(ValueError):
        audit_service.execute_audited_action(
            transaction_session, current, commit_then_fail
        )
    with sa.orm.Session(transaction_engine) as other:
        assert other.get(TransactionItem, batch_id) is None
    audit_service.record_failed_attempt(
        transaction_session, current, AuditResultCode.CONFLICT
    )
    record = transaction_session.get(TransactionEvent, current.id)
    assert record.outcome == AuditOutcome.FAILURE
    assert record.result_code == "conflict"


@pytest.mark.parametrize(
    "operation", ["commit_question_import", "publish_question_import"]
)
def test_mismatched_batch_receipt_rejects_success(transaction_session, operation):
    current = attempt(operation, uuid4())
    result = (
        batch_result(uuid4())
        if operation == "commit_question_import"
        else batch_result(uuid4(), published_count=1)
    )
    with pytest.raises(audit_service.AuditUnavailableError, match="target"):
        audit_service.execute_audited_action(
            transaction_session, current, lambda _session: result
        )
    assert (
        transaction_session.scalar(sa.select(sa.func.count(TransactionEvent.id))) == 0
    )


def test_failed_required_audit_write_rolls_back_import(
    transaction_session, transaction_engine, monkeypatch
):
    current = attempt("publish_question_import", uuid4())
    original = audit_service.write_record

    def fail_success(session, record):
        if record.outcome == AuditOutcome.SUCCESS:
            raise audit_service.AuditUnavailableError("hidden detail")
        original(session, record)

    monkeypatch.setattr(audit_service, "write_record", fail_success)

    def publish(work):
        work.add(TransactionItem(id=current.target_id, value="published"))
        work.commit()
        return batch_result(current.target_id, published_count=1)

    with pytest.raises(audit_service.AuditUnavailableError):
        audit_service.execute_audited_action(transaction_session, current, publish)
    with sa.orm.Session(transaction_engine) as other:
        assert other.get(TransactionItem, current.target_id) is None
    audit_service.record_failed_attempt(
        transaction_session, current, AuditResultCode.OPERATION_FAILED
    )
    row = transaction_session.get(TransactionEvent, current.id)
    assert row.outcome == AuditOutcome.FAILURE
    assert row.result_code == "operation_failed"
