"""JHEP-111 2B: real import endpoints, real ORM, signed roles and audit writes.

The existing action_database/domain fixtures run against isolated SQLite and,
when RUN_DB_INTEGRATION=1, rollback-owned local PostgreSQL temporary schemas.
No production database or import storage backend is needed for these operations.
"""

from copy import deepcopy
from uuid import uuid4

import pytest
from sqlmodel import select
from test_audit_action_api import action_database as action_database  # noqa: F401
from test_audit_action_api import domain as domain  # noqa: F401

from app.models import Question, QuestionVersion
from app.models.audit_log import AuditLogEvent
from app.models.question_import_batch import QuestionImportBatch
from app.models.question_import_row import QuestionImportRow
from app.services import audit_action_service as audit_service
from app.services.question_import_validation_service import question_content_fingerprint

ROOT = "/api/v1/admin/question-imports"


def seed_ready_batch(domain, *, uploader="contributor", rows=1, corrupt_row=None):
    batch = QuestionImportBatch(
        uploaded_by_id=domain.ids[uploader],
        original_filename=f"test-{uuid4().hex}.xlsx",
        file_type="xlsx",
        file_size_bytes=192,
        file_sha256=uuid4().hex * 2,
        template_version="2.0",
        status="ready",
        total_rows=rows,
        valid_rows=rows,
        error_rows=0,
    )
    domain.session.add(batch)
    domain.session.flush()
    for index in range(rows):
        payload = deepcopy(domain.payload)
        payload["question_text"] = f"PRIVATE-IMPORTED-QUESTION-{index}-{batch.id}"
        if index == corrupt_row:
            # Still a non-null normalized document and fingerprint, so the
            # service reaches validation after earlier rows were staged.
            payload["difficulty"] = "not-a-valid-difficulty"
        fingerprint = question_content_fingerprint(
            certification_id=uuid_from_string(payload["certification_id"]),
            category_id=uuid_from_string(payload["category_id"]),
            question_type=payload["question_type"],
            question_text=payload["question_text"],
        )
        domain.session.add(
            QuestionImportRow(
                batch_id=batch.id,
                row_number=index + 2,
                raw_payload={},
                normalized_payload=payload,
                status="valid",
                content_fingerprint=fingerprint,
            )
        )
    domain.session.commit()
    return batch.id


def uuid_from_string(value):
    from uuid import UUID

    return UUID(value)


def post(domain, batch_id, operation, *, actor="administrator"):
    headers = {} if actor is None else domain.headers[actor]
    return domain.client.post(f"{ROOT}/{batch_id}/{operation}", headers=headers)


def audit_rows(domain):
    domain.session.expire_all()
    return list(
        domain.session.exec(
            select(AuditLogEvent).order_by(AuditLogEvent.occurred_at, AuditLogEvent.id)
        ).all()
    )


def question_versions(domain):
    domain.session.expire_all()
    return list(domain.session.exec(select(QuestionVersion)).all())


def assert_event(
    row, *, action, target_id, actor_id, outcome="success", code="completed"
):
    assert row.action == action
    assert row.target_type == "import_batch"
    assert row.target_id == target_id
    assert row.actor_id == actor_id
    assert row.outcome == outcome
    assert row.result_code == code
    assert set(row.__dict__) >= {
        "action",
        "target_type",
        "target_id",
        "actor_id",
        "outcome",
        "result_code",
    }


def test_commit_and_repeated_commit_record_one_attempt_each(domain):
    batch_id = seed_ready_batch(domain, rows=2)
    first = post(domain, batch_id, "commit", actor="contributor")
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["already_imported"] is False
    assert body["created_count"] == 2
    assert len(set(body["created_question_ids"])) == 2
    assert all(v.publication_status == "draft" for v in question_versions(domain))

    again = post(domain, batch_id, "commit", actor="contributor")
    assert again.status_code == 200, again.text
    assert again.json()["already_imported"] is True
    assert again.json()["created_question_ids"] == body["created_question_ids"]
    assert len(domain.session.exec(select(Question)).all()) == 2
    rows = audit_rows(domain)
    assert len(rows) == 2
    assert_event(
        rows[0],
        action="question_import.committed",
        target_id=batch_id,
        actor_id=domain.ids["contributor"],
    )
    assert_event(
        rows[1],
        action="question_import.committed",
        target_id=batch_id,
        actor_id=domain.ids["contributor"],
        code="unchanged",
    )
    assert rows[0].id != rows[1].id
    assert all("PRIVATE-" not in repr(row) for row in rows)


def test_publish_records_one_batch_event_and_repeat_is_unchanged(domain):
    batch_id = seed_ready_batch(domain, rows=2)
    assert post(domain, batch_id, "commit", actor="contributor").status_code == 200
    first = post(domain, batch_id, "publish")
    assert first.status_code == 200, first.text
    assert first.json()["published_count"] == 2
    assert all(v.publication_status == "active" for v in question_versions(domain))
    repeated = post(domain, batch_id, "publish")
    assert repeated.status_code == 200, repeated.text
    assert repeated.json()["published_count"] == 0
    assert repeated.json()["already_published_count"] == 2
    rows = audit_rows(domain)
    assert [row.action for row in rows] == [
        "question_import.committed",
        "question_import.published",
        "question_import.published",
    ]
    assert_event(
        rows[1],
        action="question_import.published",
        target_id=batch_id,
        actor_id=domain.ids["administrator"],
    )
    assert_event(
        rows[2],
        action="question_import.published",
        target_id=batch_id,
        actor_id=domain.ids["administrator"],
        code="unchanged",
    )


@pytest.mark.parametrize(
    ("operation", "actor", "expected_status", "expected_code"),
    [
        ("commit", None, 401, "unauthenticated"),
        ("commit", "learner", 403, "forbidden"),
        ("publish", None, 401, "unauthenticated"),
        ("publish", "contributor", 403, "forbidden"),
        ("publish", "learner", 403, "forbidden"),
    ],
)
def test_permission_denials_leave_batch_untouched_and_emit_failure(
    domain, operation, actor, expected_status, expected_code
):
    batch_id = seed_ready_batch(domain)
    response = post(domain, batch_id, operation, actor=actor)
    assert response.status_code == expected_status, response.text
    assert domain.session.get(QuestionImportBatch, batch_id).status == "ready"
    (row,) = audit_rows(domain)
    assert_event(
        row,
        action=f"question_import.{'committed' if operation == 'commit' else 'published'}",
        target_id=batch_id,
        actor_id=domain.ids[actor] if actor else None,
        outcome="failure",
        code=expected_code,
    )


@pytest.mark.parametrize("operation", ["commit", "publish"])
def test_malformed_and_missing_batch_ids_have_safe_events(domain, operation):
    malformed = post(domain, "NO-UUID", operation)
    assert malformed.status_code == 422, malformed.text
    nonexistent = post(domain, uuid4(), operation)
    assert nonexistent.status_code == 404, nonexistent.text
    first, second = audit_rows(domain)
    assert (
        first.action
        == second.action
        == f"question_import.{'committed' if operation == 'commit' else 'published'}"
    )
    assert first.target_id is None
    assert first.result_code == "validation_failed"
    assert second.result_code == "not_found"
    assert second.target_id is not None


def test_conflicting_import_state_is_audited_without_write(domain):
    batch_id = seed_ready_batch(domain)
    batch = domain.session.get(QuestionImportBatch, batch_id)
    batch.status = "uploaded"
    domain.session.commit()
    rejected = post(domain, batch_id, "commit", actor="contributor")
    assert rejected.status_code == 409, rejected.text
    assert audit_rows(domain)[0].result_code == "conflict"
    domain.session.expire_all()
    assert domain.session.get(QuestionImportBatch, batch_id).status == "uploaded"
    assert not domain.session.exec(select(Question)).all()


def test_invalid_second_row_rolls_back_all_questions_and_records_failure(domain):
    batch_id = seed_ready_batch(domain, rows=2, corrupt_row=1)
    response = post(domain, batch_id, "commit", actor="contributor")
    assert response.status_code == 409, response.text
    domain.session.expire_all()
    assert domain.session.get(QuestionImportBatch, batch_id).status == "ready"
    assert not domain.session.exec(select(Question)).all()
    (row,) = audit_rows(domain)
    assert row.action == "question_import.committed"
    assert row.outcome == "failure"
    assert row.result_code == "conflict"


def test_publish_conflict_preserves_pending_questions_and_audits(domain):
    batch_id = seed_ready_batch(domain)
    assert post(domain, batch_id, "commit", actor="contributor").status_code == 200
    domain.session.expire_all()
    (version,) = question_versions(domain)
    version.review_status = "submitted"
    version.publication_status = "draft"
    domain.session.commit()
    rejected = post(domain, batch_id, "publish")
    assert rejected.status_code == 409, rejected.text
    assert question_versions(domain)[0].review_status == "submitted"
    assert question_versions(domain)[0].publication_status == "draft"
    assert [row.outcome for row in audit_rows(domain)] == ["success", "failure"]


@pytest.mark.parametrize("operation", ["commit", "publish"])
def test_required_audit_failure_rolls_back_batch_mutation(
    domain, operation, monkeypatch
):
    batch_id = seed_ready_batch(domain)
    if operation == "publish":
        assert post(domain, batch_id, "commit", actor="contributor").status_code == 200
    before_count = len(audit_rows(domain))
    original = audit_service.write_record

    def fail_success(session, record):
        if record.outcome == "success":
            raise audit_service.AuditUnavailableError(
                "sensitive internal database error"
            )
        return original(session, record)

    monkeypatch.setattr(audit_service, "write_record", fail_success)
    response = post(
        domain,
        batch_id,
        operation,
        actor="contributor" if operation == "commit" else "administrator",
    )
    assert response.status_code == 503, response.text
    assert response.json()["detail"]["code"] == "AUDIT_UNAVAILABLE"
    assert "sensitive internal" not in response.text
    domain.session.expire_all()
    assert len(audit_rows(domain)) == before_count + 1
    assert audit_rows(domain)[-1].outcome == "failure"
    if operation == "commit":
        assert domain.session.get(QuestionImportBatch, batch_id).status == "ready"
        assert not domain.session.exec(select(Question)).all()
    else:
        assert question_versions(domain)[0].publication_status == "draft"


def test_total_audit_outage_cannot_commit_import(domain, monkeypatch):
    batch_id = seed_ready_batch(domain)

    def fail_all(_session, _record):
        raise audit_service.AuditUnavailableError("hidden")

    monkeypatch.setattr(audit_service, "write_record", fail_all)
    response = post(domain, batch_id, "commit", actor="contributor")
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "AUDIT_UNAVAILABLE"
    domain.session.expire_all()
    assert domain.session.get(QuestionImportBatch, batch_id).status == "ready"
    assert not audit_rows(domain)
    assert not domain.session.exec(select(Question)).all()


def test_read_api_filters_import_actions_and_omits_payload(domain):
    batch_id = seed_ready_batch(domain)
    assert post(domain, batch_id, "commit", actor="contributor").status_code == 200
    response = domain.client.get(
        "/api/v1/admin/audit-logs",
        params={"action": "question_import.committed"},
        headers=domain.headers["administrator"],
    )
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "private, no-store"
    body = response.json()
    assert body["total"] == 1
    assert body["items"][0]["target_id"] == str(batch_id)
    assert body["items"][0]["target_type"] == "import_batch"
    assert "PRIVATE-" not in response.text


def test_administrator_can_commit_contributor_upload_as_actual_actor(domain):
    batch_id = seed_ready_batch(domain, uploader="contributor")
    response = post(domain, batch_id, "commit", actor="administrator")
    assert response.status_code == 200, response.text
    (event,) = audit_rows(domain)
    assert_event(
        event,
        action="question_import.committed",
        target_id=batch_id,
        actor_id=domain.ids["administrator"],
    )
    # Question authorship remains the workbook uploader's identity.
    (question,) = domain.session.exec(select(Question)).all()
    assert question.created_by_id == domain.ids["contributor"]


def test_contributor_cannot_commit_another_users_batch(domain):
    batch_id = seed_ready_batch(domain, uploader="administrator")
    response = post(domain, batch_id, "commit", actor="contributor")
    assert response.status_code == 404, response.text
    (event,) = audit_rows(domain)
    assert_event(
        event,
        action="question_import.committed",
        target_id=batch_id,
        actor_id=domain.ids["contributor"],
        outcome="failure",
        code="not_found",
    )
    assert not domain.session.exec(select(Question)).all()
