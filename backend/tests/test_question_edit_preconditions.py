"""Regression tests for question edit precondition ordering."""

from uuid import uuid4

import pytest

from app.core.roles import UserRole
from app.models.question_version import QuestionVersion
from app.models.user import User
from app.services.admin_question_service import (
    QuestionDraftNotEditableError,
    QuestionEditPreconditionRequiredError,
    QuestionPublishedRevisionForbiddenError,
    _validate_edit_preconditions,
)


def make_version(
    *,
    publication_status="draft",
    review_status="pending",
):
    return QuestionVersion(
        question_id=uuid4(),
        version_number=1,
        question_text="Example question",
        question_type="short_answer",
        submitted_by_id=uuid4(),
        publication_status=publication_status,
        review_status=review_status,
    )


def test_published_permission_precedes_missing_revision():
    actor = User(
        email="contributor@example.test",
        role=UserRole.CONTRIBUTOR,
    )

    version = make_version(
        publication_status="active",
        review_status="approved",
    )

    with pytest.raises(QuestionPublishedRevisionForbiddenError):
        _validate_edit_preconditions(
            version,
            actor=actor,
            edit_revision=None,
            require_revision=True,
        )


def test_review_state_precedes_missing_revision():
    actor = User(
        email="admin@example.test",
        role=UserRole.ADMINISTRATOR,
    )

    version = make_version(review_status="in_review")

    with pytest.raises(QuestionDraftNotEditableError):
        _validate_edit_preconditions(
            version,
            actor=actor,
            edit_revision=None,
            require_revision=True,
        )


@pytest.mark.parametrize("revision", [None, "", " "])
def test_edit_requires_nonblank_revision(revision):
    actor = User(
        email="admin@example.test",
        role=UserRole.ADMINISTRATOR,
    )

    with pytest.raises(QuestionEditPreconditionRequiredError):
        _validate_edit_preconditions(
            make_version(),
            actor=actor,
            edit_revision=revision,
            require_revision=True,
        )


def test_stale_revision_is_rejected():
    actor = User(
        email="admin@example.test",
        role=UserRole.ADMINISTRATOR,
    )

    with pytest.raises(
        QuestionDraftNotEditableError,
        match="changed since you opened",
    ):
        _validate_edit_preconditions(
            make_version(),
            actor=actor,
            edit_revision="stale-revision",
            require_revision=True,
        )


def test_legacy_internal_call_without_revision_remains_supported():
    actor = User(
        email="admin@example.test",
        role=UserRole.ADMINISTRATOR,
    )

    _validate_edit_preconditions(
        make_version(),
        actor=actor,
        edit_revision=None,
        require_revision=False,
    )
