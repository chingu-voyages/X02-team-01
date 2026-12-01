"""Database-backed tests for event persistence and server-side filtering."""

from datetime import UTC, datetime
from unittest.mock import Mock
from uuid import UUID, uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import Column, Integer, MetaData, String, Table
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, create_engine, select
from sqlmodel.pool import StaticPool

from app.models.audit_log import AuditLogEvent
from app.schemas.audit_log import AuditEventInput, AuditLogQuery
from app.services.audit_log_service import (
    AuditWriteError,
    list_audit_events,
    record_audit_event,
)

probe_table = Table(
    "jhep111_test_transaction_probe",
    MetaData(),
    Column("id", Integer, primary_key=True),
    Column("value", String(20), nullable=False),
)


def read_probe(session):
    return session.execute(
        select(probe_table.c.value).where(probe_table.c.id == 1)
    ).scalar_one_or_none()


@pytest.fixture
def session():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    AuditLogEvent.__table__.create(engine)
    probe_table.create(engine)
    with Session(engine) as current:
        yield current
    engine.dispose()


def make_event(**overrides):
    values = {
        "action": "account.role_changed",
        "actor_id": uuid4(),
        "target_type": "account",
        "target_id": uuid4(),
        "outcome": "success",
        "result_code": "completed",
    }
    values.update(overrides)
    return AuditEventInput(**values)


def test_writer_does_not_commit_or_rollback():
    session = Mock(spec=Session)
    record_audit_event(session, make_event())
    session.add.assert_called_once()
    session.flush.assert_called_once_with()
    session.commit.assert_not_called()
    session.rollback.assert_not_called()


def test_writer_never_swallows_storage_failure():
    session = Mock(spec=Session)
    session.flush.side_effect = SQLAlchemyError("private database sentinel")
    with pytest.raises(
        AuditWriteError, match="Required audit recording is unavailable"
    ) as error:
        record_audit_event(session, make_event())
    assert "private database sentinel" not in str(error.value)
    session.commit.assert_not_called()


def test_writer_requires_the_closed_contract(session):
    with pytest.raises(TypeError, match="AuditEventInput is required"):
        record_audit_event(session, {"password": "never-store-this"})
    assert list_audit_events(session, AuditLogQuery()).total == 0


def test_copied_event_is_revalidated(session):
    invalid = make_event().model_copy(update={"result_code": "unsafe arbitrary text"})
    with pytest.raises(ValidationError):
        record_audit_event(session, invalid)
    assert list_audit_events(session, AuditLogQuery()).total == 0


def test_event_and_mutation_share_rollback(session):
    session.execute(probe_table.insert().values(id=1, value="before"))
    session.commit()
    session.execute(
        probe_table.update().where(probe_table.c.id == 1).values(value="after")
    )
    record_audit_event(session, make_event())
    session.rollback()
    assert read_probe(session) == "before"
    assert list_audit_events(session, AuditLogQuery()).total == 0


def test_duplicate_attempt_id_cannot_persist_twice(session):
    event = make_event()
    record_audit_event(session, event)
    session.commit()
    session.expunge_all()
    with pytest.raises(AuditWriteError):
        record_audit_event(session, event)
    session.rollback()
    assert list_audit_events(session, AuditLogQuery()).total == 1


def test_audit_failure_lets_caller_roll_back_business_mutation(session):
    event = make_event()
    record_audit_event(session, event)
    session.execute(probe_table.insert().values(id=1, value="before"))
    session.commit()
    session.expunge_all()
    session.execute(
        probe_table.update().where(probe_table.c.id == 1).values(value="after")
    )
    with pytest.raises(AuditWriteError):
        record_audit_event(session, event)
    session.rollback()
    assert read_probe(session) == "before"


def test_failure_event_can_survive_business_rollback(session):
    session.execute(probe_table.insert().values(id=1, value="discarded"))
    session.flush()
    session.rollback()
    event = make_event(outcome="failure", result_code="conflict")
    record_audit_event(session, event)
    session.commit()
    assert read_probe(session) is None
    page = list_audit_events(session, AuditLogQuery())
    assert page.total == 1
    assert page.items[0].outcome == "failure"


def test_unknown_failed_target_does_not_require_a_foreign_key(session):
    event = make_event(outcome="failure", result_code="not_found", actor_id=None)
    record_audit_event(session, event)
    session.commit()
    assert session.get(AuditLogEvent, event.id).target_id == event.target_id


def test_no_op_attempt_is_recordable_once(session):
    record_audit_event(session, make_event(result_code="unchanged"))
    session.commit()
    assert (
        list_audit_events(session, AuditLogQuery()).items[0].result_code == "unchanged"
    )


def test_newest_first_and_deterministic_tie_break(session):
    first = datetime(2026, 11, 28, 12, tzinfo=UTC)
    second = datetime(2026, 11, 28, 13, tzinfo=UTC)
    for value, stamp in [(1, first), (3, second), (2, second)]:
        record_audit_event(session, make_event(id=UUID(int=value), occurred_at=stamp))
    session.commit()
    page = list_audit_events(session, AuditLogQuery(limit=2))
    assert [row.id.int for row in page.items] == [3, 2]
    assert (page.total, page.has_more) == (3, True)
    next_page = list_audit_events(session, AuditLogQuery(limit=2, offset=2))
    assert [row.id.int for row in next_page.items] == [1]
    assert not next_page.has_more


def test_date_filter_includes_the_entire_utc_day(session):
    stamps = [
        datetime(2026, 11, 27, 23, 59, 59, 999999, tzinfo=UTC),
        datetime(2026, 11, 28, 0, 0, 0, 0, tzinfo=UTC),
        datetime(2026, 11, 28, 23, 59, 59, 999999, tzinfo=UTC),
        datetime(2026, 11, 29, 0, 0, 0, 0, tzinfo=UTC),
    ]
    for stamp in stamps:
        record_audit_event(session, make_event(occurred_at=stamp))
    session.commit()
    page = list_audit_events(
        session, AuditLogQuery(date_from="2026-11-28", date_to="2026-11-28")
    )
    assert page.total == 2
    assert all(row.occurred_at.day == 28 for row in page.items)


def test_filters_are_combined_and_total_matches(session):
    actor = uuid4()
    values = [
        make_event(actor_id=actor, outcome="failure", result_code="conflict"),
        make_event(actor_id=actor),
        make_event(outcome="failure", result_code="conflict"),
        make_event(actor_id=actor, action="question.created", target_type="question"),
    ]
    for event in values:
        record_audit_event(session, event)
    session.commit()
    page = list_audit_events(
        session,
        AuditLogQuery(actor_id=actor, outcome="failure", action="account.role_changed"),
    )
    assert page.total == 1
    assert page.items[0].id == values[0].id


def test_empty_and_out_of_range_pages_are_honest(session):
    assert list_audit_events(session, AuditLogQuery()).total == 0
    record_audit_event(session, make_event())
    session.commit()
    page = list_audit_events(session, AuditLogQuery(offset=10))
    assert page.total == 1
    assert page.items == []
    assert not page.has_more


def test_log_queries_do_not_create_more_audit_events(session):
    record_audit_event(session, make_event())
    session.commit()
    for _ in range(3):
        assert list_audit_events(session, AuditLogQuery()).total == 1
    assert len(session.exec(select(AuditLogEvent)).all()) == 1
