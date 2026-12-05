from collections.abc import Iterator
from datetime import UTC, datetime
from uuid import uuid4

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
from sqlmodel import Session, SQLModel, create_engine, select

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
from app.schemas.admin_question import QuestionDraftCreate
from app.services.admin_question_service import create_question_draft

app = FastAPI()
app.include_router(admin.router, prefix="/admin")


@pytest.fixture
def engine():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @sa.event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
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
def session(engine) -> Iterator[Session]:
    with Session(engine) as database_session:
        yield database_session


@pytest.fixture
def client(session: Session) -> Iterator[TestClient]:
    def override_session() -> Iterator[Session]:
        yield session

    app.dependency_overrides[get_session] = override_session
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def create_user(session: Session, role: UserRole) -> User:
    user = make_domain_user(email=f"{uuid4()}@example.test", role=role)
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def auth_header(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {domain_access_token(user)}"}


def seed_scope(session: Session) -> tuple[Certification, Category]:
    certification = Certification(
        name="Example Certification",
        code=f"CERT-{uuid4().hex[:8]}",
    )
    session.add(certification)
    session.flush()
    category = Category(
        certification_id=certification.id,
        name="Example Category",
    )
    session.add(category)
    session.commit()
    return certification, category


def seed_other_category(session: Session) -> Category:
    certification = Certification(
        name="Other Certification",
        code=f"OTHER-{uuid4().hex[:8]}",
    )
    session.add(certification)
    session.flush()
    category = Category(
        certification_id=certification.id,
        name="Other Category",
    )
    session.add(category)
    session.commit()
    return category


def create_mc_draft(
    session: Session,
    *,
    owner: User,
    certification: Certification,
    category: Category,
):
    payload = QuestionDraftCreate.model_validate(
        {
            "certification_id": certification.id,
            "category_id": category.id,
            "difficulty": "medium",
            "question_text": "Original question",
            "question_type": "multiple_choice",
            "explanation": "Original explanation",
            "options": [
                {"option_text": "Original correct", "is_correct": True},
                {"option_text": "Original incorrect", "is_correct": False},
            ],
        }
    )
    return create_question_draft(session, payload, actor_id=owner.id)


def edit_mc_payload(category: Category | None = None) -> dict[str, object]:
    return {
        "category_id": str(category.id) if category is not None else None,
        "difficulty": "hard",
        "question_text": "Updated draft question",
        "question_type": "multiple_choice",
        "allows_multiple_answers": True,
        "explanation": "Updated explanation",
        "options": [
            {"option_text": "New first", "is_correct": True},
            {"option_text": "New second", "is_correct": True},
            {"option_text": "New third", "is_correct": False},
        ],
    }


def test_contributor_can_edit_owned_draft_in_place(
    client: TestClient,
    session: Session,
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=contributor,
        certification=certification,
        category=category,
    )

    response = client.patch(
        f"/admin/questions/{created.question_id}",
        headers=question_revision_headers(
            client, f"/admin/questions/{created.question_id}", auth_header(contributor)
        ),
        json=edit_mc_payload(category),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["question_version_id"] == str(created.question_version_id)
    assert body["version_number"] == 1
    assert body["question_text"] == "Updated draft question"
    assert body["difficulty"] == "hard"
    assert body["review_status"] == "pending"
    assert body["publication_status"] == "draft"
    assert body["submitted_by_id"] == str(contributor.id)
    assert body["options"] == [
        {"position": 1, "option_text": "New first", "is_correct": True},
        {"position": 2, "option_text": "New second", "is_correct": True},
        {"position": 3, "option_text": "New third", "is_correct": False},
    ]


def test_administrator_can_edit_contributor_draft(
    client: TestClient,
    session: Session,
):
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=contributor,
        certification=certification,
        category=category,
    )

    response = client.patch(
        f"/admin/questions/{created.question_id}",
        headers=question_revision_headers(
            client,
            f"/admin/questions/{created.question_id}",
            auth_header(administrator),
        ),
        json=edit_mc_payload(category),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["created_by_id"] == str(contributor.id)
    assert body["submitted_by_id"] == str(administrator.id)
    assert body["review_status"] == "pending"
    assert body["publication_status"] == "draft"


def test_contributor_cannot_edit_another_contributors_question(
    client: TestClient,
    session: Session,
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    owner = create_user(session, UserRole.CONTRIBUTOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=owner,
        certification=certification,
        category=category,
    )

    response = client.patch(
        f"/admin/questions/{created.question_id}",
        headers=auth_header(contributor),
        json=edit_mc_payload(category),
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Question not found"}
    version = session.get(QuestionVersion, created.question_version_id)
    assert version is not None
    assert version.question_text == "Original question"


def test_learner_cannot_edit_draft(
    client: TestClient,
    session: Session,
):
    learner = create_user(session, UserRole.LEARNER)
    owner = create_user(session, UserRole.CONTRIBUTOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=owner,
        certification=certification,
        category=category,
    )

    response = client.patch(
        f"/admin/questions/{created.question_id}",
        headers=auth_header(learner),
        json=edit_mc_payload(category),
    )

    assert response.status_code == 403
    version = session.get(QuestionVersion, created.question_version_id)
    assert version is not None
    assert version.question_text == "Original question"


def test_edit_can_switch_multiple_choice_to_short_answer_atomically(
    client: TestClient,
    session: Session,
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=contributor,
        certification=certification,
        category=category,
    )

    response = client.patch(
        f"/admin/questions/{created.question_id}",
        headers=question_revision_headers(
            client, f"/admin/questions/{created.question_id}", auth_header(contributor)
        ),
        json={
            "category_id": str(category.id),
            "difficulty": "easy",
            "question_text": "What does MVP stand for?",
            "question_type": "short_answer",
            "explanation": "Expanded form",
            "expected_answer": "Minimum Viable Product",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["question_type"] == "short_answer"
    assert body["options"] == []
    assert body["expected_answer"] == "Minimum Viable Product"
    assert session.exec(select(AnswerOption)).all() == []
    keys = session.exec(select(TextAnswerKey)).all()
    assert len(keys) == 1
    assert keys[0].question_version_id == created.question_version_id


def test_invalid_category_scope_does_not_mutate_draft(
    client: TestClient,
    session: Session,
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=contributor,
        certification=certification,
        category=category,
    )
    other_category = seed_other_category(session)

    response = client.patch(
        f"/admin/questions/{created.question_id}",
        headers=question_revision_headers(
            client, f"/admin/questions/{created.question_id}", auth_header(contributor)
        ),
        json=edit_mc_payload(other_category),
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "Category does not belong to the selected certification"
    }
    question = session.get(Question, created.question_id)
    version = session.get(QuestionVersion, created.question_version_id)
    assert question is not None
    assert version is not None
    assert question.category_id == category.id
    assert question.difficulty == "medium"
    assert version.question_text == "Original question"


def test_client_cannot_override_workflow_status_during_edit(
    client: TestClient,
    session: Session,
):
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=contributor,
        certification=certification,
        category=category,
    )
    payload = edit_mc_payload(category)
    payload["publication_status"] = "active"
    payload["review_status"] = "approved"

    response = client.patch(
        f"/admin/questions/{created.question_id}",
        headers=question_revision_headers(
            client, f"/admin/questions/{created.question_id}", auth_header(contributor)
        ),
        json=payload,
    )

    assert response.status_code == 422
    version = session.get(QuestionVersion, created.question_version_id)
    assert version is not None
    assert version.review_status == "pending"
    assert version.publication_status == "draft"
    assert version.question_text == "Original question"


def test_contributor_cannot_revise_active_question(
    client: TestClient,
    session: Session,
):
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    contributor = create_user(session, UserRole.CONTRIBUTOR)
    administrator_id = administrator.id
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=contributor,
        certification=certification,
        category=category,
    )
    version = session.get(QuestionVersion, created.question_version_id)
    assert version is not None
    version.reviewed_by_id = administrator_id
    version.reviewed_at = datetime.now(UTC)
    version.review_status = "approved"
    version.publication_status = "active"
    session.add(version)
    session.commit()

    payload = edit_mc_payload(category)
    payload["difficulty"] = "medium"

    response = client.patch(
        f"/admin/questions/{created.question_id}",
        headers=auth_header(contributor),
        json=payload,
    )

    assert response.status_code == 403
    assert response.json() == {
        "detail": "Only administrators can revise published questions"
    }
    versions = session.exec(
        select(QuestionVersion).where(
            QuestionVersion.question_id == created.question_id
        )
    ).all()
    assert len(versions) == 1
    assert versions[0].publication_status == "active"


def test_missing_question_returns_not_found(
    client: TestClient,
    session: Session,
):
    administrator = create_user(session, UserRole.ADMINISTRATOR)
    _certification, category = seed_scope(session)

    response = client.patch(
        f"/admin/questions/{uuid4()}",
        headers=auth_header(administrator),
        json=edit_mc_payload(category),
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Question not found"}


def _edit_revision(detail: dict[str, object]) -> str:
    """Proposed conditional-edit contract, using existing detail fields."""
    return "|".join(
        str(detail[field])
        for field in (
            "question_version_id",
            "last_updated",
            "review_status",
            "publication_status",
        )
    )


@pytest.mark.parametrize("published", [False, True], ids=["draft", "published"])
def test_stale_question_edit_returns_conflict(
    client: TestClient,
    session: Session,
    published: bool,
):
    first_admin = create_user(session, UserRole.ADMINISTRATOR)
    second_admin = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=first_admin,
        certification=certification,
        category=category,
    )
    path = f"/admin/questions/{created.question_id}"
    first_headers = auth_header(first_admin)
    second_headers = auth_header(second_admin)

    if published:
        publication = client.post(f"{path}/publish", headers=first_headers)
        assert publication.status_code == 200

    first_read = client.get(path, headers=first_headers)
    second_read = client.get(path, headers=second_headers)
    assert first_read.status_code == second_read.status_code == 200
    original = first_read.json()
    revision = _edit_revision(original)
    assert revision == _edit_revision(second_read.json())

    first_payload = edit_mc_payload(category)
    first_payload["difficulty"] = "medium"
    first_payload["question_text"] = "First administrator's changes"
    first_save = client.patch(
        path,
        headers={**first_headers, "X-Question-Edit-Revision": revision},
        json=first_payload,
    )
    assert first_save.status_code == 200
    saved = first_save.json()
    assert saved["question_text"] == first_payload["question_text"]
    assert saved["version_number"] == (2 if published else 1)
    assert _edit_revision(saved) != revision

    stale_payload = edit_mc_payload(category)
    stale_payload["difficulty"] = "medium"
    stale_payload["question_text"] = "Second administrator's stale changes"
    stale_payload["options"] = [
        {"option_text": "Stale correct", "is_correct": True},
        {"option_text": "Stale incorrect", "is_correct": False},
    ]
    stale_save = client.patch(
        path,
        headers={**second_headers, "X-Question-Edit-Revision": revision},
        json=stale_payload,
    )
    current = client.get(path, headers=first_headers)
    assert current.status_code == 200
    assert (stale_save.status_code, current.json()) == (409, saved)

    # An intentional retry must use the revision obtained from a fresh read.
    fresh_save = client.patch(
        path,
        headers={
            **second_headers,
            "X-Question-Edit-Revision": _edit_revision(current.json()),
        },
        json=stale_payload,
    )
    assert fresh_save.status_code == 200
    assert fresh_save.json()["question_text"] == stale_payload["question_text"]
    assert fresh_save.json()["question_version_id"] == saved["question_version_id"]

    versions = session.exec(
        select(QuestionVersion)
        .where(QuestionVersion.question_id == created.question_id)
        .order_by(QuestionVersion.version_number)
    ).all()
    assert len(versions) == (2 if published else 1)
    if published:
        assert versions[0].publication_status == "active"
        assert versions[0].question_text == "Original question"


def test_stale_draft_edit_cannot_create_revision_after_publication(
    client: TestClient,
    session: Session,
):
    editor = create_user(session, UserRole.ADMINISTRATOR)
    publisher = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)
    created = create_mc_draft(
        session,
        owner=editor,
        certification=certification,
        category=category,
    )
    path = f"/admin/questions/{created.question_id}"
    editor_headers = auth_header(editor)
    snapshot = client.get(path, headers=editor_headers)
    assert snapshot.status_code == 200
    revision = _edit_revision(snapshot.json())

    publication = client.post(f"{path}/publish", headers=auth_header(publisher))
    assert publication.status_code == 200
    published = publication.json()
    assert published["publication_status"] == "active"
    assert _edit_revision(published) != revision

    payload = edit_mc_payload(category)
    payload["difficulty"] = "medium"
    stale_save = client.patch(
        path,
        headers={**editor_headers, "X-Question-Edit-Revision": revision},
        json=payload,
    )
    current = client.get(path, headers=editor_headers)
    assert current.status_code == 200
    assert (stale_save.status_code, current.json()) == (409, published)
    versions = session.exec(
        select(QuestionVersion).where(
            QuestionVersion.question_id == created.question_id
        )
    ).all()
    assert len(versions) == 1


@pytest.mark.parametrize(
    "role",
    [UserRole.CONTRIBUTOR, UserRole.ADMINISTRATOR],
)
def test_optional_model_answer_and_ai_preference_round_trip(
    client: TestClient,
    session: Session,
    role: UserRole,
):
    author = create_user(session, role)
    certification, category = seed_scope(session)
    headers = auth_header(author)

    payload = {
        "category_id": str(category.id),
        "difficulty": "medium",
        "question_text": "Explain Agile.",
        "question_type": "short_answer",
        "explanation": "Explain iterative delivery.",
        "expected_answer": None,
        "ai_assistance_enabled": False,
        "rubric": [{"name": "Accuracy", "points": 2}],
    }

    response = client.post(
        "/admin/questions",
        headers=headers,
        json={
            **payload,
            "certification_id": str(certification.id),
        },
    )
    assert response.status_code == 201, response.text

    url = f"/admin/questions/{response.json()['question_id']}"

    saved = client.get(url, headers=headers)
    assert saved.status_code == 200
    assert saved.json()["expected_answer"] is None
    assert saved.json()["ai_assistance_enabled"] is False
    assert saved.json()["max_points"] == 2

    # Older clients that omit the preference must preserve it.
    edit = dict(payload)
    edit.pop("ai_assistance_enabled")

    response = client.patch(
        url,
        headers=question_revision_headers(client, url, headers),
        json=edit,
    )
    assert response.status_code == 200, response.text
    assert response.json()["ai_assistance_enabled"] is False

    # Explicitly enabling AI must survive another read.
    response = client.patch(
        url,
        headers=question_revision_headers(client, url, headers),
        json={
            **payload,
            "expected_answer": "Iterative delivery and feedback.",
            "ai_assistance_enabled": True,
        },
    )
    assert response.status_code == 200, response.text

    saved = client.get(url, headers=headers)
    assert saved.status_code == 200
    assert saved.json()["ai_assistance_enabled"] is True
    assert saved.json()["expected_answer"] == ("Iterative delivery and feedback.")
    assert saved.json()["max_points"] == 2


def test_ai_preference_revision_preserves_published_version(
    client: TestClient,
    session: Session,
):
    admin = create_user(session, UserRole.ADMINISTRATOR)
    certification, category = seed_scope(session)

    payload = {
        "category_id": str(category.id),
        "difficulty": "medium",
        "question_text": "Explain Agile.",
        "question_type": "short_answer",
        "explanation": "Iterative delivery.",
        "expected_answer": "Deliver value iteratively.",
        "ai_assistance_enabled": True,
        "rubric": [{"name": "Accuracy", "points": 2}],
    }

    created = create_question_draft(
        session,
        QuestionDraftCreate.model_validate(
            {
                **payload,
                "certification_id": str(certification.id),
            }
        ),
        actor_id=admin.id,
    )

    original = session.get(QuestionVersion, created.question_version_id)
    reviewer_id = admin.id

    original.reviewed_by_id = reviewer_id
    original.reviewed_at = datetime.now(UTC)
    original.review_status = "approved"
    original.publication_status = "active"
    session.add(original)
    session.commit()

    url = f"/admin/questions/{created.question_id}"
    headers = auth_header(admin)

    response = client.patch(
        url,
        headers=question_revision_headers(client, url, headers),
        json={
            **payload,
            "ai_assistance_enabled": False,
            "expected_answer": None,
        },
    )

    assert response.status_code == 200, response.text
    assert response.json()["version_number"] == 2
    assert response.json()["ai_assistance_enabled"] is False
    assert response.json()["expected_answer"] is None

    session.refresh(original)
    assert original.ai_assistance_enabled is True
    assert original.publication_status == "active"

    original_key = session.exec(
        select(TextAnswerKey).where(TextAnswerKey.question_version_id == original.id)
    ).one()

    assert original_key.expected_answer == ("Deliver value iteratively.")
    assert original_key.max_points == 2
