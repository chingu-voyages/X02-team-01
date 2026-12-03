"""JHEP-225: real routers, SQL persistence, selection, readiness and access control.

Reuse the existing isolated SQLite HTTP fixture; no deployed database is used.
The repository's PostgreSQL integration gate and browser tests run separately.
"""

from collections import Counter
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import select
from test_learner_published_exams import (
    _headers,
    _seed_bank,
    _user,
    environment,  # noqa: F401
)

from app.models import (
    ExamAttempt,
    ExamAttemptQuestion,
    PracticeExam,
    Question,
    QuestionVersion,
)

BASE = "/api/v1/admin/practice-exams"


@pytest.fixture
def bank(request: pytest.FixtureRequest):
    # The existing cross-router fixture is re-exported above for pytest.
    client, session = request.getfixturevalue("environment")
    admin, learner = _user(session, "administrator"), _user(session)
    cert, category = _seed_bank(session, admin, count=2)
    for kind in ("short_answer", "essay"):
        for index in range(2):
            question = Question(
                certification_id=cert.id,
                category_id=category.id,
                difficulty="easy",
                created_by_id=admin.id,
            )
            session.add(question)
            session.flush()
            session.add(
                QuestionVersion(
                    question_id=question.id,
                    version_number=1,
                    question_text=f"{kind} fixture {index}",
                    question_type=kind,
                    allows_multiple_answers=False,
                    review_status="approved",
                    publication_status="active",
                    is_flagged=False,
                    submitted_by_id=admin.id,
                    reviewed_by_id=admin.id,
                    reviewed_at=datetime.now(UTC),
                )
            )
    session.commit()
    return client, session, admin, learner, cert, category


def create(bank, total=4, short=1, essay=1, *, legacy=False):
    client, _, admin, _, cert, category = bank
    data = {
        "certification_id": str(cert.id),
        "category_id": str(category.id),
        "name": f"Mix {uuid4().hex[:8]}",
        "question_count": total,
    }
    if not legacy:
        data.update(short_answer_count=short, essay_count=essay)
    response = client.post(BASE, headers=_headers(admin), json=data)
    assert response.status_code == 201, response.text
    return response.json()


def publish(bank, exam, state=True):
    client, _, admin, *_ = bank
    reviewed = client.get(f"{BASE}/{exam['id']}", headers=_headers(admin))
    assert reviewed.status_code == 200, reviewed.text
    return client.patch(
        f"{BASE}/{exam['id']}/publication",
        headers=_headers(admin),
        json={
            "is_published": state,
            "expected_configuration_token": reviewed.json()["configuration_token"],
        },
    )


def start(bank, exam, user=None, **extra):
    client, _, _, learner, cert, category = bank
    return client.post(
        "/api/v1/exams",
        headers=_headers(user or learner),
        json={
            "practice_exam_id": exam["id"],
            "certification_id": str(cert.id),
            "category_id": str(category.id),
            "question_count": exam["question_count"],
            **extra,
        },
    )


def assignments(session, attempt_id):
    return session.exec(
        select(ExamAttemptQuestion.question_version_id, QuestionVersion.question_type)
        .join(
            QuestionVersion,
            QuestionVersion.id == ExamAttemptQuestion.question_version_id,
        )
        .where(ExamAttemptQuestion.attempt_id == UUID(attempt_id))
        .order_by(ExamAttemptQuestion.position)
    ).all()


def test_availability_is_scoped_admin_only_and_has_zero_safe_counts(bank):
    client, _, admin, learner, cert, category = bank
    url = f"{BASE}/question-availability?certification_id={cert.id}&category_id={category.id}"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=_headers(learner)).status_code == 403
    result = client.get(url, headers=_headers(admin))
    assert result.status_code == 200, result.text
    assert {
        key: result.json()[key] for key in ("multiple_choice", "short_answer", "essay")
    } == {
        "multiple_choice": 2,
        "short_answer": 2,
        "essay": 2,
    }
    assert (
        client.get(
            f"{BASE}/question-availability?certification_id={uuid4()}&category_id={category.id}",
            headers=_headers(admin),
        ).status_code
        == 404
    )


@pytest.mark.parametrize(
    "total,short,essay", [(2, 0, 0), (2, 2, 0), (2, 0, 2), (4, 1, 1)]
)
def test_published_attempt_uses_exact_counts_without_duplicates(
    bank, total, short, essay
):
    exam = create(bank, total, short, essay)
    assert exam["short_answer_count"] == short and exam["essay_count"] == essay
    assert publish(bank, exam).status_code == 200
    response = start(bank, exam)
    assert response.status_code == 201, response.text
    rows = assignments(bank[1], response.json()["attempt_id"])
    assert len(rows) == len({row.question_version_id for row in rows}) == total
    expected = {
        "multiple_choice": total - short - essay,
        "short_answer": short,
        "essay": essay,
    }
    actual = Counter(row.question_type for row in rows)
    assert {kind: actual[kind] for kind in expected} == expected


def test_shortage_can_save_draft_but_cannot_publish(bank):
    exam = create(bank, 3, 3, 0)
    assert not exam["readiness"]["ready"]
    assert any(
        "short-answer" in issue["message"] for issue in exam["readiness"]["issues"]
    )
    response = publish(bank, exam)
    assert response.status_code == 409
    assert bank[1].get(PracticeExam, UUID(exam["id"])).status == "draft"


def test_pool_change_hides_catalog_and_start_never_substitutes_other_type(bank):
    client, session, _, learner, *_ = bank
    exam = create(bank, 2, 0, 2)
    assert publish(bank, exam).status_code == 200
    for version in session.exec(
        select(QuestionVersion).where(QuestionVersion.question_type == "essay")
    ).all():
        version.is_flagged = True
        session.add(version)
    session.commit()
    catalog = client.get("/api/v1/exams/catalog", headers=_headers(learner)).json()
    assert exam["id"] not in {item["id"] for item in catalog["exams"]}
    response = start(bank, exam)
    assert response.status_code == 409, response.text
    assert response.json()["detail"]["code"] == "PRACTICE_EXAM_UNAVAILABLE"
    assert "mix" in response.text.lower()
    assert not session.exec(
        select(ExamAttempt).where(ExamAttempt.practice_exam_id == UUID(exam["id"]))
    ).all()


def test_edit_preserves_pinned_attempt_and_legacy_client_preserves_custom_mix(bank):
    client, session, admin, _, cert, category = bank
    exam = create(bank, 2, 0, 0)
    assert publish(bank, exam).status_code == 200
    attempt = start(bank, exam).json()
    original = assignments(session, attempt["attempt_id"])
    unpublished = publish(bank, exam, False)
    assert unpublished.status_code == 200
    data = {
        "certification_id": str(cert.id),
        "category_id": str(category.id),
        "name": exam["name"],
        "question_count": 2,
        "expected_configuration_token": unpublished.json()["configuration_token"],
    }
    # Omitting mix fields must not silently clear an existing explicit mix.
    saved = client.put(f"{BASE}/{exam['id']}", headers=_headers(admin), json=data)
    assert saved.status_code == 200, saved.text
    assert saved.json()["short_answer_count"] == saved.json()["essay_count"] == 0
    data.update(short_answer_count=1, essay_count=1)
    data["expected_configuration_token"] = saved.json()["configuration_token"]
    updated = client.put(f"{BASE}/{exam['id']}", headers=_headers(admin), json=data)
    assert updated.status_code == 200, updated.text
    assert assignments(session, attempt["attempt_id"]) == original
    assert publish(bank, updated.json()).status_code == 200
    future = start(bank, updated.json(), _user(session)).json()
    assert Counter(
        row.question_type for row in assignments(session, future["attempt_id"])
    ) == {"short_answer": 1, "essay": 1}
    assert assignments(session, attempt["attempt_id"]) == original


def test_legacy_exam_stays_automatic_and_published_exam_cannot_be_edited(bank):
    client, _, admin, _, cert, category = bank
    exam = create(bank, 6, legacy=True)
    assert exam["short_answer_count"] is None and exam["essay_count"] is None
    published = publish(bank, exam)
    assert published.status_code == 200
    assert start(bank, exam).status_code == 201
    response = client.put(
        f"{BASE}/{exam['id']}",
        headers=_headers(admin),
        json={
            "certification_id": str(cert.id),
            "category_id": str(category.id),
            "name": exam["name"],
            "question_count": 6,
            "short_answer_count": 2,
            "essay_count": 2,
            "expected_configuration_token": published.json()["configuration_token"],
        },
    )
    assert response.status_code == 409
    assert "Unpublish the practice exam" in response.json()["detail"]


@pytest.mark.parametrize(
    "short,essay", [(-1, 0), (0, -1), (3, 3), (None, 0), (0, None)]
)
def test_database_rejects_invalid_mix_even_without_api(bank, short, essay):
    exam = create(bank, 2, 0, 0)
    session = bank[1]
    # Let SQLAlchemy bind UUID values in the model's native DB representation.
    record = session.get(PracticeExam, UUID(exam["id"]))
    with pytest.raises(IntegrityError):
        session.execute(
            PracticeExam.__table__.update()
            .where(PracticeExam.id == record.id)
            .values(short_answer_count=short, essay_count=essay)
        )
        session.commit()
    session.rollback()


def test_server_blocks_legacy_total_edit_that_breaks_saved_mix(bank):
    client, _, admin, _, cert, category = bank
    exam = create(bank, 4, 2, 2)
    response = client.put(
        f"{BASE}/{exam['id']}",
        headers=_headers(admin),
        json={
            "certification_id": str(cert.id),
            "category_id": str(category.id),
            "name": exam["name"],
            "question_count": 1,
            "expected_configuration_token": exam["configuration_token"],
        },
    )
    assert response.status_code == 409
    assert isinstance(response.json()["detail"], str)
