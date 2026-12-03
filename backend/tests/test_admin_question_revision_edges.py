"""Conditional editing must protect media changes and review transitions."""

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session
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
from test_admin_question_image_api import FakeR2Storage, image_bytes

from app.core.roles import UserRole
from app.services.admin_question_image_service import (
    QuestionImageNotFoundError,
    add_question_image,
    remove_question_image,
    replace_question_image,
)
from app.services.admin_question_service import publish_question_draft
from app.services.question_image_validation import ValidatedQuestionImage


def _snapshot(client: TestClient, path: str, headers: dict[str, str]) -> dict:
    response = client.get(path, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def _image(alt_text: str) -> ValidatedQuestionImage:
    return ValidatedQuestionImage(
        content=image_bytes(),
        media_type="image/png",
        extension="png",
        width=8,
        height=8,
        alt_text=alt_text,
    )


@pytest.mark.parametrize("operation", ["add", "replace", "remove"])
def test_media_change_invalidates_open_content_editor(
    client: TestClient,
    session: Session,
    operation: str,
):
    editor = create_user(session, UserRole.ADMINISTRATOR)
    media_editor = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=editor, certification=certification, category=category
    )
    question_id = created.question_id
    path = f"/admin/questions/{question_id}"
    headers = auth_header(editor)
    storage = FakeR2Storage()
    existing = None
    if operation != "add":
        existing = add_question_image(
            session,
            question_id=question_id,
            image=_image("Original diagram"),
            actor=media_editor,
            storage=storage,
        )

    original = _snapshot(client, path, headers)
    revision = _edit_revision(original)

    if operation == "add":
        add_question_image(
            session,
            question_id=question_id,
            image=_image("New diagram"),
            actor=media_editor,
            storage=storage,
        )
    elif operation == "replace":
        assert existing is not None
        replace_question_image(
            session,
            question_id=question_id,
            image_id=existing.id,
            image=_image("Replacement diagram"),
            actor=media_editor,
            storage=storage,
        )
    else:
        assert existing is not None
        remove_question_image(
            session,
            question_id=question_id,
            image_id=existing.id,
            actor=media_editor,
            storage=storage,
        )

    saved = _snapshot(client, path, headers)
    assert saved["question_version_id"] == original["question_version_id"]
    assert saved["images"] != original["images"]
    assert saved["question_text"] == original["question_text"]
    if operation == "remove":
        assert saved["images"] == []
    else:
        assert len(saved["images"]) == 1
        assert saved["images"][0]["alt_text"] == (
            "New diagram" if operation == "add" else "Replacement diagram"
        )

    response = client.patch(
        path,
        headers={**headers, "X-Question-Edit-Revision": revision},
        json=edit_mc_payload(category),
    )
    current = _snapshot(client, path, headers)
    assert (response.status_code, current) == (409, saved)


@pytest.mark.parametrize("operation", ["replace", "remove"])
def test_unknown_image_id_cannot_mutate_current_draft_image(
    client: TestClient,
    session: Session,
    operation: str,
):
    actor = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    question_id = created.question_id
    path = f"/admin/questions/{question_id}"
    headers = auth_header(actor)
    storage = FakeR2Storage()
    existing = add_question_image(
        session,
        question_id=question_id,
        image=_image("Keep this diagram"),
        actor=actor,
        storage=storage,
    )
    saved = _snapshot(client, path, headers)
    unknown_id = uuid4()
    assert unknown_id != existing.id
    upload_count = len(storage.upload_calls)
    delete_count = len(storage.delete_calls)

    with pytest.raises(QuestionImageNotFoundError):
        if operation == "replace":
            replace_question_image(
                session,
                question_id=question_id,
                image_id=unknown_id,
                image=_image("Unexpected replacement"),
                actor=actor,
                storage=storage,
            )
        else:
            remove_question_image(
                session,
                question_id=question_id,
                image_id=unknown_id,
                actor=actor,
                storage=storage,
            )

    assert _snapshot(client, path, headers) == saved
    assert len(storage.upload_calls) == upload_count
    assert len(storage.delete_calls) == delete_count


def test_review_round_trip_invalidates_original_draft_revision(
    client: TestClient, session: Session
):
    owner = create_user(session, UserRole.CONTRIBUTOR)
    reviewer = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=owner, certification=certification, category=category
    )
    path = f"/admin/questions/{created.question_id}"
    owner_headers = auth_header(owner)
    reviewer_headers = auth_header(reviewer)
    original = _snapshot(client, path, owner_headers)
    revision = _edit_revision(original)

    submitted = client.post(f"{path}/submit", headers=owner_headers)
    assert submitted.status_code == 200, submitted.text
    started = client.post(f"{path}/start-review", headers=reviewer_headers)
    assert started.status_code == 200, started.text
    requested = client.post(
        f"{path}/request-changes",
        headers=reviewer_headers,
        json={"review_note": "Please clarify the explanation."},
    )
    assert requested.status_code == 200, requested.text
    current = _snapshot(client, path, owner_headers)
    assert current["question_version_id"] == original["question_version_id"]
    assert current["review_status"] == original["review_status"] == "pending"
    assert current["publication_status"] == original["publication_status"] == "draft"
    assert _edit_revision(current) != revision

    response = client.patch(
        path,
        headers={**owner_headers, "X-Question-Edit-Revision": revision},
        json=edit_mc_payload(category),
    )
    assert (response.status_code, _snapshot(client, path, owner_headers)) == (
        409,
        current,
    )


@pytest.mark.parametrize("revision", [None, ""], ids=["missing", "empty"])
def test_content_edit_requires_revision_precondition(
    client: TestClient, session: Session, revision: str | None
):
    """Proposed stricter API contract: no unconditional content overwrites."""
    actor = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    path = f"/admin/questions/{created.question_id}"
    headers = auth_header(actor)
    saved = _snapshot(client, path, headers)
    edit_headers = dict(headers)
    if revision is not None:
        edit_headers["X-Question-Edit-Revision"] = revision
    response = client.patch(path, headers=edit_headers, json=edit_mc_payload(category))
    assert (response.status_code, _snapshot(client, path, headers)) == (428, saved)


@pytest.mark.parametrize("operation", ["replace", "remove"])
def test_foreign_image_id_cannot_mutate_current_draft(
    client: TestClient, session: Session, operation: str
):
    actor = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    first = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    second = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    storage = FakeR2Storage()
    add_question_image(
        session,
        question_id=first.question_id,
        image=_image("First diagram"),
        actor=actor,
        storage=storage,
    )
    foreign = add_question_image(
        session,
        question_id=second.question_id,
        image=_image("Second diagram"),
        actor=actor,
        storage=storage,
    )
    path = f"/admin/questions/{first.question_id}"
    headers = auth_header(actor)
    saved = _snapshot(client, path, headers)
    with pytest.raises(QuestionImageNotFoundError):
        if operation == "replace":
            replace_question_image(
                session,
                question_id=first.question_id,
                image_id=foreign.id,
                image=_image("Unexpected replacement"),
                actor=actor,
                storage=storage,
            )
        else:
            remove_question_image(
                session,
                question_id=first.question_id,
                image_id=foreign.id,
                actor=actor,
                storage=storage,
            )
    assert _snapshot(client, path, headers) == saved
    assert len(storage.upload_calls) == 2
    assert storage.delete_calls == []


def test_published_image_alias_is_valid_only_for_unchanged_copy(
    client: TestClient, session: Session
):
    actor = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session, owner=actor, certification=certification, category=category
    )
    question_id = created.question_id
    path = f"/admin/questions/{question_id}"
    headers = auth_header(actor)
    storage = FakeR2Storage()
    original = add_question_image(
        session,
        question_id=question_id,
        image=_image("Original published diagram"),
        actor=actor,
        storage=storage,
    )
    publish_question_draft(session, question_id, actor=actor)
    published = _snapshot(client, path, headers)
    payload = edit_mc_payload(category)
    payload["difficulty"] = "medium"
    edited = client.patch(
        path,
        headers={**headers, "X-Question-Edit-Revision": _edit_revision(published)},
        json=payload,
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["images"][0]["id"] != str(original.id)
    replacement = replace_question_image(
        session,
        question_id=question_id,
        image_id=original.id,
        image=_image("New draft diagram"),
        actor=actor,
        storage=storage,
    )
    saved = _snapshot(client, path, headers)
    assert saved["images"][0]["id"] == str(replacement.id)
    assert replacement.id != original.id
    with pytest.raises(QuestionImageNotFoundError):
        remove_question_image(
            session,
            question_id=question_id,
            image_id=original.id,
            actor=actor,
            storage=storage,
        )
    assert _snapshot(client, path, headers) == saved
    assert len(storage.upload_calls) == 2
    assert storage.delete_calls == []
