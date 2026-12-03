"""Media mutations must use the exact revision observed by their caller."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session
from test_admin_question_edit_api import (
    _edit_revision,
    app,
    auth_header,
    create_mc_draft,
    create_user,
    edit_mc_payload,
    seed_scope,
)
from test_admin_question_edit_api import client as client
from test_admin_question_edit_api import engine as engine
from test_admin_question_edit_api import session as session
from test_admin_question_image_api import FakeR2Storage, image_bytes
from test_admin_question_revision_edges import _image, _snapshot

from app.api.v1.endpoints import admin
from app.core.roles import UserRole
from app.services.admin_question_image_service import (
    add_question_image,
    replace_question_image,
)
from app.services.admin_question_service import publish_question_draft


@pytest.fixture
def media_storage(monkeypatch: pytest.MonkeyPatch) -> FakeR2Storage:
    storage = FakeR2Storage()
    monkeypatch.setitem(app.dependency_overrides, admin.get_r2_storage, lambda: storage)
    return storage


def _mutate_media(
    client: TestClient,
    path: str,
    headers: dict[str, str],
    operation: str,
    image_id: str | None = None,
):
    if operation == "remove":
        assert image_id is not None
        return client.delete(f"{path}/images/{image_id}", headers=headers)
    files = {"file": ("diagram.png", image_bytes(), "image/png")}
    data = {"alt_text": "Requested diagram"}
    if operation == "add":
        return client.post(f"{path}/images", headers=headers, files=files, data=data)
    assert operation == "replace" and image_id is not None
    return client.patch(
        f"{path}/images/{image_id}", headers=headers, files=files, data=data
    )


@pytest.mark.parametrize("operation", ["content", "add", "replace", "remove"])
@pytest.mark.parametrize("state", ["submitted", "in_review"])
@pytest.mark.parametrize("role", [UserRole.CONTRIBUTOR, UserRole.ADMINISTRATOR])
def test_current_revision_cannot_edit_question_during_review(
    client: TestClient,
    session: Session,
    media_storage: FakeR2Storage,
    operation: str,
    state: str,
    role: UserRole,
):
    owner = create_user(session, UserRole.CONTRIBUTOR)
    reviewer = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=owner, certification=certification, category=category
    )
    path = f"/admin/questions/{created.question_id}"
    image_id = None
    if operation in {"replace", "remove"}:
        image = add_question_image(
            session,
            question_id=created.question_id,
            image=_image("Original diagram"),
            actor=owner,
            storage=media_storage,
        )
        image_id = str(image.id)

    response = client.post(f"{path}/submit", headers=auth_header(owner))
    assert response.status_code == 200, response.text
    if state == "in_review":
        response = client.post(f"{path}/start-review", headers=auth_header(reviewer))
        assert response.status_code == 200, response.text

    actor = owner if role == UserRole.CONTRIBUTOR else reviewer
    headers = auth_header(actor)
    saved = _snapshot(client, path, headers)
    assert saved["review_status"] == state
    headers = {**headers, "X-Question-Edit-Revision": _edit_revision(saved)}
    uploads_before = list(media_storage.upload_calls)
    deletes_before = list(media_storage.delete_calls)

    if operation == "content":
        response = client.patch(path, headers=headers, json=edit_mc_payload(category))
    else:
        response = _mutate_media(client, path, headers, operation, image_id)

    assert response.status_code == 409, response.text
    assert _snapshot(client, path, headers) == saved
    assert media_storage.upload_calls == uploads_before
    assert media_storage.delete_calls == deletes_before


@pytest.mark.parametrize("operation", ["add", "replace", "remove"])
@pytest.mark.parametrize("precondition", ["current", "stale", "missing", "empty"])
def test_media_mutation_requires_current_revision(
    client: TestClient,
    session: Session,
    media_storage: FakeR2Storage,
    operation: str,
    precondition: str,
):
    actor = create_user(session, UserRole.ADMINISTRATOR)
    other = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    path = f"/admin/questions/{created.question_id}"
    headers = auth_header(actor)
    other_headers = auth_header(other)
    image_id = None
    if operation != "add":
        image = add_question_image(
            session,
            question_id=created.question_id,
            image=_image("Original diagram"),
            actor=actor,
            storage=media_storage,
        )
        image_id = str(image.id)

    original = _snapshot(client, path, headers)
    revision = _edit_revision(original)
    if precondition == "stale":
        updated = client.patch(
            path,
            headers={**other_headers, "X-Question-Edit-Revision": revision},
            json=edit_mc_payload(category),
        )
        assert updated.status_code == 200, updated.text
        assert _edit_revision(updated.json()) != revision
        assert updated.json()["images"] == original["images"]

    saved = _snapshot(client, path, headers)
    uploads_before = list(media_storage.upload_calls)
    deletes_before = list(media_storage.delete_calls)
    request_headers = dict(headers)
    if precondition != "missing":
        request_headers["X-Question-Edit-Revision"] = (
            "" if precondition == "empty" else revision
        )
    response = _mutate_media(client, path, request_headers, operation, image_id)
    current = _snapshot(client, path, headers)

    if precondition != "current":
        expected_status = 409 if precondition == "stale" else 428
        assert (response.status_code, current) == (expected_status, saved)
        assert media_storage.upload_calls == uploads_before
        assert media_storage.delete_calls == deletes_before
        return

    assert (
        response.status_code == {"add": 201, "replace": 200, "remove": 204}[operation]
    ), response.text
    assert _edit_revision(current) != revision
    assert current["question_text"] == saved["question_text"]
    assert current["question_version_id"] == saved["question_version_id"]
    if operation == "remove":
        assert current["images"] == []
        assert media_storage.upload_calls == uploads_before
        assert len(media_storage.delete_calls) == len(deletes_before) + 1
    else:
        assert len(current["images"]) == 1
        assert current["images"][0]["alt_text"] == "Requested diagram"
        assert len(media_storage.upload_calls) == len(uploads_before) + 1
        assert len(media_storage.delete_calls) == len(deletes_before) + (
            operation == "replace"
        )


@pytest.mark.parametrize("operation", ["replace", "remove"])
def test_stale_media_request_cannot_change_replaced_image_with_same_id(
    client: TestClient,
    session: Session,
    media_storage: FakeR2Storage,
    operation: str,
):
    actor = create_user(session, UserRole.ADMINISTRATOR)
    other = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    path = f"/admin/questions/{created.question_id}"
    headers = auth_header(actor)
    existing = add_question_image(
        session,
        question_id=created.question_id,
        image=_image("Original diagram"),
        actor=actor,
        storage=media_storage,
    )
    image_id = existing.id
    original = _snapshot(client, path, headers)
    revision = _edit_revision(original)
    replacement = replace_question_image(
        session,
        question_id=created.question_id,
        image_id=image_id,
        image=_image("Other administrator's diagram"),
        actor=other,
        storage=media_storage,
    )
    assert replacement.id == image_id
    saved = _snapshot(client, path, headers)
    assert _edit_revision(saved) != revision
    uploads_before = list(media_storage.upload_calls)
    deletes_before = list(media_storage.delete_calls)
    response = _mutate_media(
        client,
        path,
        {**headers, "X-Question-Edit-Revision": revision},
        operation,
        str(image_id),
    )
    assert (response.status_code, _snapshot(client, path, headers)) == (409, saved)
    assert media_storage.upload_calls == uploads_before
    assert media_storage.delete_calls == deletes_before


def test_stale_media_add_after_publication_does_not_create_draft(
    client: TestClient,
    session: Session,
    media_storage: FakeR2Storage,
):
    actor = create_user(session, UserRole.ADMINISTRATOR)
    other = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    path = f"/admin/questions/{created.question_id}"
    headers = auth_header(actor)
    original = _snapshot(client, path, headers)
    revision = _edit_revision(original)
    publish_question_draft(session, created.question_id, actor=other)
    saved = _snapshot(client, path, headers)
    assert saved["publication_status"] == "active"
    assert _edit_revision(saved) != revision
    response = _mutate_media(
        client, path, {**headers, "X-Question-Edit-Revision": revision}, "add"
    )
    assert (response.status_code, _snapshot(client, path, headers)) == (409, saved)
    assert media_storage.upload_calls == []
    assert media_storage.delete_calls == []
