"""Save receipts must describe the mutation that actually succeeded."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select
from test_admin_question_api import create_payload
from test_admin_question_edit_api import (
    _edit_revision,
    auth_header,
    create_mc_draft,
    create_user,
    edit_mc_payload,
    seed_scope,
)
from test_admin_question_edit_api import client as client
from test_admin_question_edit_api import engine as engine
from test_admin_question_edit_api import session as session
from test_admin_question_media_preconditions import _mutate_media
from test_admin_question_media_preconditions import media_storage as media_storage
from test_admin_question_revision_edges import _snapshot

from app.api.v1.endpoints.admin import _question_detail_response
from app.core.roles import UserRole
from app.models.question_version import QuestionVersion
from app.schemas.admin_question import QuestionDraftEdit
from app.services.admin_question_service import (
    edit_question_draft,
    publish_question_draft,
)


def test_create_receipt_can_authorize_first_image(
    client: TestClient,
    session: Session,
    media_storage,
):
    actor = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    headers = auth_header(actor)
    response = client.post(
        "/admin/questions",
        headers=headers,
        json=create_payload(certification.id, category.id),
    )
    assert response.status_code == 201, response.text
    receipt = response.json()
    path = f"/admin/questions/{receipt['question_id']}"
    revision = _edit_revision(receipt)
    assert revision == _edit_revision(_snapshot(client, path, headers))
    image = _mutate_media(
        client, path, {**headers, "X-Question-Edit-Revision": revision}, "add"
    )
    assert image.status_code == 201, image.text
    assert len(media_storage.upload_calls) == 1


@pytest.mark.parametrize("published", [False, True], ids=["draft", "published"])
def test_edit_receipt_cannot_adopt_later_revision(
    client: TestClient,
    session: Session,
    media_storage,
    monkeypatch: pytest.MonkeyPatch,
    published: bool,
):
    actor = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    question_id = created.question_id
    path = f"/admin/questions/{question_id}"
    headers = auth_header(actor)
    if published:
        publish_question_draft(session, question_id, actor=actor)
    original = _snapshot(client, path, headers)
    revision = _edit_revision(original)
    payload = edit_mc_payload(category)
    payload["difficulty"] = "medium"
    payload["question_text"] = "First saved edit"
    edit = QuestionDraftEdit.model_validate(payload)
    real_commit = session.commit
    bind = session.get_bind()

    def commit_then_later_write():
        # Deterministically model a second transaction that commits immediately
        # after the first releases its lock, before the first returns.
        real_commit()
        with Session(bind) as other_session:
            latest = other_session.exec(
                select(QuestionVersion)
                .where(QuestionVersion.question_id == question_id)
                .order_by(QuestionVersion.version_number.desc())
            ).first()
            assert latest is not None
            assert latest.question_text == "First saved edit"
            latest.question_text = "Later administrator edit"
            latest.submitted_at += timedelta(seconds=1)
            other_session.add(latest)
            other_session.commit()

    with monkeypatch.context() as patch:
        patch.setattr(session, "commit", commit_then_later_write)
        detail = edit_question_draft(
            session,
            question_id,
            edit,
            actor=actor,
            edit_revision=revision,
            require_revision=True,
        )
    receipt = _question_detail_response(detail).model_dump(mode="json")
    saved = _snapshot(client, path, headers)
    assert saved["question_text"] == "Later administrator edit"
    assert receipt["question_text"] == "First saved edit"
    assert _edit_revision(receipt) != _edit_revision(saved)
    image = _mutate_media(
        client,
        path,
        {**headers, "X-Question-Edit-Revision": _edit_revision(receipt)},
        "add",
    )
    assert image.status_code == 409, image.text
    assert _snapshot(client, path, headers) == saved
    assert media_storage.upload_calls == []
