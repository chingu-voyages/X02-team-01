from collections.abc import Iterator
from uuid import UUID, uuid4

import pytest
import sqlalchemy as sa
from admin_auth_fixtures import (
    domain_access_token,
    make_domain_user,
    question_revision_headers,
)
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.api.v1.endpoints import admin
from app.core.roles import UserRole
from app.db.session import get_session
from app.models.answer_option import AnswerOption
from app.models.category import Category
from app.models.certification import Certification
from app.models.question import Question
from app.models.question_image import QuestionImage
from app.models.question_version import QuestionVersion
from app.models.rubric_criterion import RubricCriterion
from app.models.text_answer_key import TextAnswerKey
from app.models.user import User

app = FastAPI()
app.include_router(
    admin.router,
    prefix="/admin",
)


@pytest.fixture
def engine():
    engine = create_engine(
        "sqlite://",
        connect_args={
            "check_same_thread": False,
        },
        poolclass=StaticPool,
    )

    @sa.event.listens_for(
        engine,
        "connect",
    )
    def enable_foreign_keys(
        dbapi_connection,
        _connection_record,
    ):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    SQLModel.metadata.create_all(
        engine,
        tables=[
            User.__table__,
            Certification.__table__,
            Category.__table__,
            Question.__table__,
            QuestionVersion.__table__,
            AnswerOption.__table__,
            TextAnswerKey.__table__,
            RubricCriterion.__table__,
            QuestionImage.__table__,
        ],
    )

    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture
def session(
    engine,
) -> Iterator[Session]:
    with Session(engine) as database_session:
        yield database_session


@pytest.fixture
def client(
    session: Session,
) -> Iterator[TestClient]:
    def override_session() -> Iterator[Session]:
        yield session

    app.dependency_overrides[get_session] = override_session

    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def auth_header(
    user: User,
) -> dict[str, str]:
    return {
        "Authorization": ("Bearer " + domain_access_token(user)),
    }


def create_user(
    session: Session,
    role: UserRole,
) -> User:
    user = make_domain_user(
        email=(f"{uuid4()}@example.test"),
        role=role,
    )

    session.add(user)
    session.commit()
    session.refresh(user)

    return user


def seed_catalog(
    session: Session,
) -> tuple[
    Certification,
    Category,
]:
    certification = Certification(
        name=("Rejection Feedback Certification"),
        code=(f"REJECT-{uuid4().hex[:8]}"),
    )

    session.add(certification)
    session.flush()

    category = Category(
        certification_id=(certification.id),
        name=("Review Feedback"),
    )

    session.add(category)
    session.commit()

    return (
        certification,
        category,
    )


def create_payload(
    certification_id: UUID,
    category_id: UUID,
) -> dict[str, object]:
    return {
        "certification_id": str(certification_id),
        "category_id": str(category_id),
        "difficulty": "medium",
        "question_text": "Which statement is correct?",
        "question_type": "multiple_choice",
        "allows_multiple_answers": False,
        "explanation": "The first answer is correct.",
        "options": [
            {
                "option_text": "Correct",
                "is_correct": True,
            },
            {
                "option_text": "Incorrect",
                "is_correct": False,
            },
        ],
        "expected_answer": None,
    }


def edit_payload(
    category_id: UUID,
) -> dict[str, object]:
    return {
        "category_id": str(category_id),
        "difficulty": "medium",
        "question_text": "Updated question after feedback",
        "question_type": "multiple_choice",
        "allows_multiple_answers": False,
        "explanation": "Updated explanation.",
        "options": [
            {
                "option_text": "Updated correct",
                "is_correct": True,
            },
            {
                "option_text": "Updated incorrect",
                "is_correct": False,
            },
        ],
        "expected_answer": None,
    }


def create_question(
    client: TestClient,
    contributor: User,
    certification: Certification,
    category: Category,
) -> UUID:
    response = client.post(
        "/admin/questions",
        headers=auth_header(contributor),
        json=create_payload(certification.id, category.id),
    )

    assert response.status_code == 201

    return UUID(response.json()["question_id"])


def submit_and_start_review(
    client: TestClient,
    *,
    question_id: UUID,
    contributor: User,
    administrator: User,
) -> None:
    """JHEP-119 requires submit -> start-review before an admin decision."""
    submitted = client.post(
        f"/admin/questions/{question_id}/submit",
        headers=auth_header(contributor),
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["review_status"] == "submitted"

    in_review = client.post(
        f"/admin/questions/{question_id}/start-review",
        headers=auth_header(administrator),
    )
    assert in_review.status_code == 200, in_review.text
    assert in_review.json()["review_status"] == "in_review"


def test_submission_requires_ownership_and_the_correct_role(
    client: TestClient,
    session: Session,
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    other = create_user(session, UserRole.CONTRIBUTOR)
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    learner = create_user(session, UserRole.LEARNER)
    certification, category = seed_catalog(session)
    question_id = create_question(client, contributor, certification, category)
    path = f"/admin/questions/{question_id}"

    for user in (other, administrator, learner):
        denied = client.post(f"{path}/submit", headers=auth_header(user))
        assert denied.status_code == 403, denied.text
        unchanged = client.get(path, headers=auth_header(contributor)).json()
        assert unchanged["review_status"] == "pending"
        assert unchanged["publication_status"] == "draft"

    admin_question = create_question(client, administrator, certification, category)
    admin_path = f"/admin/questions/{admin_question}"
    denied = client.post(f"{admin_path}/submit", headers=auth_header(administrator))
    assert denied.status_code == 403, denied.text
    assert (
        client.get(admin_path, headers=auth_header(administrator)).json()[
            "review_status"
        ]
        == "pending"
    )

    submitted = client.post(f"{path}/submit", headers=auth_header(contributor))
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["review_status"] == "submitted"
    assert submitted.json()["publication_status"] == "draft"
    duplicate = client.post(f"{path}/submit", headers=auth_header(contributor))
    assert duplicate.status_code == 409, duplicate.text


def test_administrator_can_recover_own_legacy_returned_draft(
    client: TestClient,
    session: Session,
):
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    other = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_catalog(session)
    question_id = create_question(client, administrator, certification, category)
    path = f"/admin/questions/{question_id}"
    detail = client.get(path, headers=auth_header(administrator)).json()
    version = session.get(QuestionVersion, UUID(detail["question_version_id"]))
    assert version is not None
    # Earlier API versions could return administrator-authored submissions.
    version.review_note = "Legacy requested changes."
    session.add(version)
    session.commit()

    denied = client.post(f"{path}/submit", headers=auth_header(other))
    assert denied.status_code == 403, denied.text
    recovered = client.post(f"{path}/submit", headers=auth_header(administrator))
    assert recovered.status_code == 200, recovered.text
    assert recovered.json()["review_status"] == "submitted"
    assert recovered.json()["publication_status"] == "draft"
    assert recovered.json()["review_note"] is None


@pytest.mark.parametrize("action", ["publish", "reject", "request-changes"])
def test_stale_review_decision_cannot_act_on_a_new_review_round(
    client: TestClient, session: Session, action: str
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_catalog(session)
    question_id = create_question(client, contributor, certification, category)
    path = f"/admin/questions/{question_id}"
    owner_headers = auth_header(contributor)
    admin_headers = auth_header(administrator)
    submit_and_start_review(
        client,
        question_id=question_id,
        contributor=contributor,
        administrator=administrator,
    )
    stale_headers = question_revision_headers(client, path, admin_headers)
    returned = client.post(
        f"{path}/request-changes",
        headers=stale_headers,
        json={"review_note": "Please revise."},
    )
    assert returned.status_code == 200, returned.text
    edited = client.patch(
        path,
        headers=question_revision_headers(client, path, owner_headers),
        json=edit_payload(category.id),
    )
    assert edited.status_code == 200, edited.text
    submit_and_start_review(
        client,
        question_id=question_id,
        contributor=contributor,
        administrator=administrator,
    )
    before = client.get(path, headers=admin_headers).json()
    fresh_headers = question_revision_headers(client, path, admin_headers)
    assert (
        stale_headers["X-Question-Edit-Revision"]
        != fresh_headers["X-Question-Edit-Revision"]
    )
    assert before["review_status"] == "in_review"
    kwargs = {} if action == "publish" else {"json": {"review_note": "Decision"}}
    denied = client.post(f"{path}/{action}", headers=stale_headers, **kwargs)
    assert denied.status_code == 409, denied.text
    assert client.get(path, headers=admin_headers).json() == before
    accepted = client.post(f"{path}/{action}", headers=fresh_headers, **kwargs)
    assert accepted.status_code == 200, accepted.text


def test_stale_submission_cannot_submit_an_edited_draft(
    client: TestClient, session: Session
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    certification, category = seed_catalog(session)
    question_id = create_question(client, contributor, certification, category)
    path = f"/admin/questions/{question_id}"
    owner_headers = auth_header(contributor)
    stale_headers = question_revision_headers(client, path, owner_headers)
    edited = client.patch(path, headers=stale_headers, json=edit_payload(category.id))
    assert edited.status_code == 200, edited.text
    denied = client.post(f"{path}/submit", headers=stale_headers)
    assert denied.status_code == 409, denied.text
    assert client.get(path, headers=owner_headers).json()["review_status"] == "pending"
    accepted = client.post(
        f"{path}/submit", headers=question_revision_headers(client, path, owner_headers)
    )
    assert accepted.status_code == 200, accepted.text


def test_stale_start_review_cannot_start_a_new_submission(
    client: TestClient, session: Session
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_catalog(session)
    question_id = create_question(client, contributor, certification, category)
    path = f"/admin/questions/{question_id}"
    owner_headers = auth_header(contributor)
    admin_headers = auth_header(administrator)
    submitted = client.post(f"{path}/submit", headers=owner_headers)
    assert submitted.status_code == 200, submitted.text
    stale_headers = question_revision_headers(client, path, admin_headers)
    started = client.post(f"{path}/start-review", headers=stale_headers)
    assert started.status_code == 200, started.text
    returned = client.post(
        f"{path}/request-changes",
        headers=admin_headers,
        json={"review_note": "Please revise."},
    )
    assert returned.status_code == 200, returned.text
    submitted = client.post(f"{path}/submit", headers=owner_headers)
    assert submitted.status_code == 200, submitted.text
    denied = client.post(f"{path}/start-review", headers=stale_headers)
    assert denied.status_code == 409, denied.text
    assert (
        client.get(path, headers=admin_headers).json()["review_status"] == "submitted"
    )
    accepted = client.post(
        f"{path}/start-review",
        headers=question_revision_headers(client, path, admin_headers),
    )
    assert accepted.status_code == 200, accepted.text


def test_stale_retirement_cannot_close_a_new_published_revision(
    client: TestClient, session: Session
):
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_catalog(session)
    question_id = create_question(client, administrator, certification, category)
    path = f"/admin/questions/{question_id}"
    admin_headers = auth_header(administrator)
    published = client.post(f"{path}/publish", headers=admin_headers)
    assert published.status_code == 200, published.text
    stale_headers = question_revision_headers(client, path, admin_headers)
    edited = client.patch(path, headers=stale_headers, json=edit_payload(category.id))
    assert edited.status_code == 200, edited.text
    republished = client.post(f"{path}/publish", headers=admin_headers)
    assert republished.status_code == 200, republished.text
    before = client.get(path, headers=admin_headers).json()
    denied = client.post(
        f"{path}/retire", headers=stale_headers, json={"confirm": True}
    )
    assert denied.status_code == 409, denied.text
    assert client.get(path, headers=admin_headers).json() == before
    accepted = client.post(
        f"{path}/retire",
        headers=question_revision_headers(client, path, admin_headers),
        json={"confirm": True},
    )
    assert accepted.status_code == 200, accepted.text


def test_requested_changes_feedback_persists_until_resubmission(
    client: TestClient,
    session: Session,
):
    """Saving a returned draft preserves feedback until the next submission."""
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_catalog(session)
    question_id = create_question(client, contributor, certification, category)
    submit_and_start_review(
        client,
        question_id=question_id,
        contributor=contributor,
        administrator=administrator,
    )

    review_note = "Please clarify why option B is incorrect."
    requested_changes = client.post(
        f"/admin/questions/{question_id}/request-changes",
        headers=auth_header(administrator),
        json={"review_note": review_note},
    )

    assert requested_changes.status_code == 200, requested_changes.text
    assert requested_changes.json()["review_status"] == "pending"
    assert requested_changes.json()["publication_status"] == "draft"
    assert requested_changes.json()["review_note"] == review_note

    contributor_view = client.get(
        f"/admin/questions/{question_id}",
        headers=auth_header(contributor),
    )
    assert contributor_view.status_code == 200
    assert contributor_view.json()["review_note"] == review_note

    edited = client.patch(
        f"/admin/questions/{question_id}",
        headers=question_revision_headers(
            client, f"/admin/questions/{question_id}", auth_header(contributor)
        ),
        json=edit_payload(category.id),
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["review_status"] == "pending"
    assert edited.json()["publication_status"] == "draft"
    assert edited.json()["review_note"] == review_note

    path = f"/admin/questions/{question_id}"
    premature = client.post(f"{path}/publish", headers=auth_header(administrator))
    assert premature.status_code == 409, premature.text
    unchanged = client.get(path, headers=auth_header(administrator))
    assert unchanged.json()["review_note"] == review_note
    assert unchanged.json()["publication_status"] == "draft"

    version_id = UUID(edited.json()["question_version_id"])
    version = session.get(QuestionVersion, version_id)
    assert version is not None
    assert version.reviewed_by_id == administrator.id
    assert version.reviewed_at is not None
    reviewed_at = version.reviewed_at

    # Repeated edits and fresh reads must not remove the current feedback.
    second_edit = client.patch(
        path,
        headers=question_revision_headers(client, path, auth_header(contributor)),
        json={**edit_payload(category.id), "question_text": "Second revision"},
    )
    assert second_edit.status_code == 200, second_edit.text
    assert second_edit.json()["review_note"] == review_note
    session.refresh(version)
    assert version.reviewed_at == reviewed_at
    for actor in (contributor, administrator):
        refreshed = client.get(path, headers=auth_header(actor))
        assert refreshed.status_code == 200
        assert refreshed.json()["review_note"] == review_note
        rows = client.get(
            "/admin/questions",
            params={"review_status": "changes_requested"},
            headers=auth_header(actor),
        )
        assert rows.status_code == 200
        assert any(
            row["question_id"] == str(question_id) and row["changes_requested"]
            for row in rows.json()["items"]
        )

    other = create_user(session, UserRole.CONTRIBUTOR)
    assert client.get(path, headers=auth_header(other)).status_code == 404

    submitted = client.post(f"{path}/submit", headers=auth_header(contributor))
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["review_status"] == "submitted"
    assert submitted.json()["review_note"] is None
    session.refresh(version)
    assert version.reviewed_by_id is None
    assert version.reviewed_at is None

    started = client.post(f"{path}/start-review", headers=auth_header(administrator))
    assert started.status_code == 200, started.text
    second_note = "Add a more precise explanation."
    returned = client.post(
        f"{path}/request-changes",
        headers=auth_header(administrator),
        json={"review_note": second_note},
    )
    assert returned.status_code == 200, returned.text
    assert returned.json()["review_note"] == second_note
    saved = client.patch(
        path,
        headers=question_revision_headers(client, path, auth_header(contributor)),
        json=edit_payload(category.id),
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["review_note"] == second_note

    blocked = client.post(f"{path}/publish", headers=auth_header(administrator))
    assert blocked.status_code == 409, blocked.text
    submit_and_start_review(
        client,
        question_id=question_id,
        contributor=contributor,
        administrator=administrator,
    )
    published = client.post(f"{path}/publish", headers=auth_header(administrator))
    assert published.status_code == 200, published.text
    assert published.json()["review_status"] == "approved"
    assert published.json()["publication_status"] == "active"
    assert published.json()["review_note"] is None


def test_rejection_feedback_is_visible_but_rejected_question_cannot_be_edited(
    client: TestClient,
    session: Session,
):
    """Rejected questions retain reviewer feedback and cannot be reactivated by edit."""
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_catalog(session)
    question_id = create_question(client, contributor, certification, category)
    submit_and_start_review(
        client,
        question_id=question_id,
        contributor=contributor,
        administrator=administrator,
    )

    review_note = "The answer is incorrect and cannot be approved."
    rejected = client.post(
        f"/admin/questions/{question_id}/reject",
        headers=auth_header(administrator),
        json={"review_note": review_note},
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["review_status"] == "rejected"
    assert rejected.json()["publication_status"] == "inactive"
    assert rejected.json()["review_note"] == review_note

    contributor_view = client.get(
        f"/admin/questions/{question_id}",
        headers=auth_header(contributor),
    )
    assert contributor_view.status_code == 200
    assert contributor_view.json()["review_status"] == "rejected"
    assert contributor_view.json()["publication_status"] == "inactive"
    assert contributor_view.json()["review_note"] == review_note

    edited = client.patch(
        f"/admin/questions/{question_id}",
        headers=question_revision_headers(
            client, f"/admin/questions/{question_id}", auth_header(contributor)
        ),
        json=edit_payload(category.id),
    )
    assert edited.status_code == 409

    still_rejected = client.get(
        f"/admin/questions/{question_id}",
        headers=auth_header(contributor),
    )
    assert still_rejected.status_code == 200
    assert still_rejected.json()["review_status"] == "rejected"
    assert still_rejected.json()["publication_status"] == "inactive"
    assert still_rejected.json()["review_note"] == review_note
