"""Actual role/question endpoints, signed auth, SQLModel and real persistence.

Every test runs on isolated SQLite. RUN_DB_INTEGRATION=1 repeats it against
PostgreSQL in a transaction-owned temporary schema; application data is untouched.
"""

import os
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from admin_auth_fixtures import (
    domain_access_token,
    make_domain_user,
    question_revision_headers,
)
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import Session, SQLModel, create_engine, select

from app.api import audit_route
from app.api.v1.router import api_router
from app.core.roles import UserRole
from app.db.session import engine as application_engine
from app.db.session import get_session
from app.models import (
    AnswerOption,
    Category,
    Certification,
    Question,
    QuestionImage,
    QuestionImportAsset,
    QuestionImportBatch,
    QuestionImportRow,
    QuestionVersion,
    RoleChangeAudit,
    RubricCriterion,
    TextAnswerKey,
    User,
)
from app.models.audit_log import AuditLogEvent
from app.services import audit_action_service as audit_service

# Explicit audit test dependencies. Never create all application metadata in
# SQLite: unrelated tables may use PostgreSQL-specific CHECK functions.
# The same small schema is used by SQLite and the isolated PostgreSQL tests.
AUDIT_TEST_TABLES = [
    model.__table__
    for model in (
        User,
        Certification,
        Category,
        Question,
        QuestionVersion,
        AnswerOption,
        TextAnswerKey,
        RubricCriterion,
        QuestionImage,
        RoleChangeAudit,
        QuestionImportBatch,
        QuestionImportAsset,
        QuestionImportRow,
        AuditLogEvent,
    )
]


@pytest.fixture(params=["sqlite", "postgres"])
def action_database(request, tmp_path):
    if request.param == "sqlite":
        engine = create_engine(
            f"sqlite:///{tmp_path / 'audit-domain.sqlite'}",
            connect_args={"check_same_thread": False},
        )

        @event.listens_for(engine, "connect")
        def foreign_keys(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")

        SQLModel.metadata.create_all(engine, tables=AUDIT_TEST_TABLES)
        try:
            with Session(engine) as session:
                yield session, lambda: Session(engine)
        finally:
            engine.dispose()
        return

    if os.getenv("RUN_DB_INTEGRATION") != "1":
        pytest.skip("Set RUN_DB_INTEGRATION=1 for local PostgreSQL integration")
    if application_engine.dialect.name != "postgresql":
        pytest.fail("The integration pass requires PostgreSQL")
    if application_engine.url.host not in {"localhost", "127.0.0.1", "::1"}:
        pytest.fail("Refusing to test against a non-local database host")

    with application_engine.connect() as connection:
        root = connection.begin()
        try:
            schema = f"jhep111_actions_{uuid4().hex}"
            connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
            connection.exec_driver_sql(f'SET LOCAL search_path TO "{schema}"')
            SQLModel.metadata.create_all(connection, tables=AUDIT_TEST_TABLES)

            def session_factory():
                return Session(
                    bind=connection, join_transaction_mode="create_savepoint"
                )

            with session_factory() as session:
                yield session, session_factory
        finally:
            root.rollback()


@pytest.fixture
def domain(action_database, monkeypatch):
    session, factory = action_database
    app = FastAPI()
    app.include_router(api_router, prefix="/api/v1")

    def override_session():
        yield session

    app.dependency_overrides[get_session] = override_session
    monkeypatch.setattr(audit_route, "_new_failure_session", factory)
    accounts = {}
    for role in UserRole:
        user = make_domain_user(
            email=f"audit-{uuid4().hex}@example.test", role=role, is_verified=True
        )
        session.add(user)
        accounts[role.value] = user
    session.commit()
    ids = {name: user.id for name, user in accounts.items()}
    headers = {
        name: {"Authorization": f"Bearer {domain_access_token(user)}"}
        for name, user in accounts.items()
    }
    certification = Certification(name="Audit test", code=f"A-{uuid4().hex[:8]}")
    session.add(certification)
    session.flush()
    category = Category(certification_id=certification.id, name="Audit category")
    session.add(category)
    session.commit()
    payload = {
        "certification_id": str(certification.id),
        "category_id": str(category.id),
        "difficulty": "medium",
        "question_text": "PRIVATE-QUESTION-never-in-audit",
        "question_type": "multiple_choice",
        "allows_multiple_answers": False,
        "explanation": "PRIVATE-EXPLANATION-never-in-audit",
        "options": [
            {"option_text": "PRIVATE-CORRECT-ANSWER", "is_correct": True},
            {"option_text": "PRIVATE-WRONG-ANSWER", "is_correct": False},
        ],
    }
    with TestClient(app) as client:
        yield SimpleNamespace(
            client=client, session=session, ids=ids, headers=headers, payload=payload
        )


def events(domain):
    return list(
        domain.session.exec(
            select(AuditLogEvent).order_by(AuditLogEvent.occurred_at, AuditLogEvent.id)
        ).all()
    )


def request_role(
    domain, *, role="contributor", actor="administrator", target=None, payload=None
):
    return domain.client.patch(
        f"/api/v1/admin/users/{target or domain.ids['learner']}/role",
        json=payload if payload is not None else {"role": role},
        headers={} if actor is None else domain.headers[actor],
    )


def create_question(domain):
    response = domain.client.post(
        "/api/v1/admin/questions",
        json=domain.payload,
        headers=domain.headers["contributor"],
    )
    assert response.status_code == 201, response.text
    return response.json()["question_id"]


def transition(domain, question_id, action, *, actor="administrator", payload=None):
    return domain.client.post(
        f"/api/v1/admin/questions/{question_id}/{action}",
        headers=domain.headers[actor],
        **({"json": payload} if payload is not None else {}),
    )


def edit_payload(domain):
    return {
        key: value for key, value in domain.payload.items() if key != "certification_id"
    }


def test_role_change_unchanged_and_revoke_keep_legacy_history(domain):
    assert request_role(domain).status_code == 200
    assert request_role(domain).status_code == 200
    assert request_role(domain, role="learner").status_code == 200
    rows = events(domain)
    assert [row.result_code for row in rows] == ["completed", "unchanged", "completed"]
    assert all(row.action == "account.role_changed" for row in rows)
    assert all(row.actor_id == domain.ids["administrator"] for row in rows)
    assert len(domain.session.exec(select(RoleChangeAudit)).all()) == 2
    assert domain.session.get(User, domain.ids["learner"]).role == "learner"


@pytest.mark.parametrize(
    ("actor", "status"), [(None, 401), ("learner", 403), ("contributor", 403)]
)
def test_denied_role_attempt_has_one_failure_and_no_legacy_change(
    domain, actor, status
):
    response = request_role(domain, actor=actor)
    assert response.status_code == status, response.text
    (row,) = events(domain)
    assert row.actor_id == (None if actor is None else domain.ids[actor])
    assert row.outcome == "failure"
    assert not domain.session.exec(select(RoleChangeAudit)).all()
    assert domain.session.get(User, domain.ids["learner"]).role == "learner"


@pytest.mark.parametrize(
    ("case", "status", "code"),
    [
        ("missing", 404, "not_found"),
        ("self", 409, "conflict"),
        ("invalid-role", 422, "validation_failed"),
        ("invalid-id", 422, "validation_failed"),
    ],
)
def test_refused_role_attempts_preserve_status_and_log_fixed_code(
    domain, case, status, code
):
    target = {
        "missing": uuid4(),
        "self": domain.ids["administrator"],
        "invalid-id": "NOT-A-UUID",
    }.get(case)
    response = request_role(
        domain,
        target=target,
        role="administrator" if case == "invalid-role" else "contributor",
    )
    assert response.status_code == status, response.text
    (row,) = events(domain)
    assert row.result_code == code
    assert row.actor_id == domain.ids["administrator"]
    if case == "invalid-id":
        assert row.target_id is None


def test_role_audit_failure_rolls_back_both_account_and_legacy_audit(
    domain, monkeypatch
):
    original = audit_service.write_record

    def fail_success(session, record):
        if record.outcome == "success":
            raise audit_service.AuditUnavailableError("unavailable")
        original(session, record)

    monkeypatch.setattr(audit_service, "write_record", fail_success)
    response = request_role(domain)
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "AUDIT_UNAVAILABLE"
    assert domain.session.get(User, domain.ids["learner"]).role == "learner"
    assert not domain.session.exec(select(RoleChangeAudit)).all()
    (row,) = events(domain)
    assert row.outcome == "failure"
    assert row.result_code == "operation_failed"


def test_total_audit_outage_never_claims_to_have_saved_a_record(domain, monkeypatch):
    def fail_all(session, record):
        raise audit_service.AuditUnavailableError("SQL password=SECRET")

    monkeypatch.setattr(audit_service, "write_record", fail_all)
    response = request_role(domain)
    assert response.status_code == 503
    assert "SECRET" not in response.text
    assert domain.session.get(User, domain.ids["learner"]).role == "learner"
    assert not events(domain)


def test_question_lifecycle_and_retirement_noop_record_exact_actions(domain):
    question_id = create_question(domain)
    response = domain.client.patch(
        f"/api/v1/admin/questions/{question_id}",
        json=edit_payload(domain),
        headers=question_revision_headers(
            domain.client,
            f"/api/v1/admin/questions/{question_id}",
            domain.headers["contributor"],
        ),
    )
    assert response.status_code == 200, response.text
    assert (
        transition(domain, question_id, "submit", actor="contributor").status_code
        == 200
    )
    assert transition(domain, question_id, "start-review").status_code == 200
    published = transition(domain, question_id, "publish")
    assert published.status_code == 200, published.text
    assert published.json()["review_status"] == "approved"
    assert published.json()["publication_status"] == "active"
    for _ in range(2):
        response = transition(domain, question_id, "retire", payload={"confirm": True})
        assert response.status_code == 200, response.text
    rows = events(domain)
    assert [row.action for row in rows] == [
        "question.created",
        "question.edited",
        "question.submitted",
        "question.review_started",
        "question.published",
        "question.retired",
        "question.retired",
    ]
    assert rows[-1].result_code == "unchanged"
    assert all(row.target_id == UUID(question_id) for row in rows)
    assert all(row.outcome == "success" for row in rows)
    assert domain.session.get(Question, UUID(question_id)) is not None


def test_rejection_remains_terminal_and_note_is_not_in_log(domain):
    question_id = create_question(domain)
    assert (
        transition(domain, question_id, "submit", actor="contributor").status_code
        == 200
    )
    response = transition(
        domain, question_id, "reject", payload={"review_note": "PRIVATE-REJECTION-NOTE"}
    )
    assert response.status_code == 200, response.text
    assert response.json()["publication_status"] == "inactive"
    response = domain.client.patch(
        f"/api/v1/admin/questions/{question_id}",
        json=edit_payload(domain),
        headers=question_revision_headers(
            domain.client,
            f"/api/v1/admin/questions/{question_id}",
            domain.headers["contributor"],
        ),
    )
    assert response.status_code == 409
    rows = events(domain)
    assert rows[-2].action == "question.rejected"
    assert rows[-1].action == "question.edited"
    assert rows[-1].outcome == "failure"
    assert "PRIVATE" not in str([row.model_dump() for row in rows])


def test_published_revision_records_edit_and_preserves_active_version(domain):
    question_id = create_question(domain)
    assert transition(domain, question_id, "publish").status_code == 200
    response = domain.client.patch(
        f"/api/v1/admin/questions/{question_id}",
        json=edit_payload(domain),
        headers=question_revision_headers(
            domain.client,
            f"/api/v1/admin/questions/{question_id}",
            domain.headers["administrator"],
        ),
    )
    assert response.status_code == 200, response.text
    versions = domain.session.exec(
        select(QuestionVersion).where(QuestionVersion.question_id == UUID(question_id))
    ).all()
    assert len(versions) == 2
    assert sorted(version.publication_status for version in versions) == [
        "active",
        "draft",
    ]
    assert events(domain)[-1].action == "question.edited"


def test_publish_audit_failure_keeps_question_draft(domain, monkeypatch):
    question_id = create_question(domain)
    original = audit_service.write_record

    def fail_publish(session, record):
        if record.action == "question.published" and record.outcome == "success":
            raise audit_service.AuditUnavailableError("unavailable")
        original(session, record)

    monkeypatch.setattr(audit_service, "write_record", fail_publish)
    response = transition(domain, question_id, "publish")
    assert response.status_code == 503
    version = domain.session.exec(
        select(QuestionVersion).where(QuestionVersion.question_id == UUID(question_id))
    ).one()
    assert version.publication_status == "draft"
    assert version.review_status == "pending"
    assert [row.outcome for row in events(domain)] == ["success", "failure"]


def test_creation_audit_failure_leaves_no_question_or_children(domain, monkeypatch):
    original = audit_service.write_record

    def fail_created(session, record):
        if record.outcome == "success":
            raise audit_service.AuditUnavailableError("unavailable")
        original(session, record)

    monkeypatch.setattr(audit_service, "write_record", fail_created)
    response = domain.client.post(
        "/api/v1/admin/questions",
        json=domain.payload,
        headers=domain.headers["contributor"],
    )
    assert response.status_code == 503
    assert not domain.session.exec(select(Question)).all()
    assert not domain.session.exec(select(QuestionVersion)).all()
    (row,) = events(domain)
    assert row.target_id is None
    assert row.action == "question.created"
    assert row.outcome == "failure"


def test_wrong_owner_and_invalid_transition_are_audited(domain):
    question_id = create_question(domain)
    response = transition(domain, question_id, "start-review")
    assert response.status_code == 409, response.text
    other = make_domain_user(
        email=f"other-{uuid4().hex}@example.test", role="contributor", is_verified=True
    )
    domain.session.add(other)
    domain.session.commit()
    response = domain.client.patch(
        f"/api/v1/admin/questions/{question_id}",
        json=edit_payload(domain),
        headers={"Authorization": f"Bearer {domain_access_token(other)}"},
    )
    assert response.status_code == 404
    assert [row.result_code for row in events(domain)] == [
        "completed",
        "conflict",
        "not_found",
    ]


def test_new_events_are_admin_readable_filtered_and_content_free(domain):
    assert request_role(domain).status_code == 200
    create_question(domain)
    response = domain.client.get(
        "/api/v1/admin/audit-logs",
        params={"action": "account.role_changed"},
        headers=domain.headers["administrator"],
    )
    assert response.status_code == 200, response.text
    assert response.json()["total"] == 1
    assert "PRIVATE" not in response.text
    assert "Authorization" not in response.text
    before = len(events(domain))
    for actor in ["learner", "contributor"]:
        # The learner was promoted above, but both roles still lack audit access.
        denied = domain.client.get(
            "/api/v1/admin/audit-logs", headers=domain.headers[actor]
        )
        assert denied.status_code == 403
    assert (
        len(events(domain)) == before
    )  # Viewer reads do not recursively audit themselves.
