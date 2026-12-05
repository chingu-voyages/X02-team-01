"""Persistence services for administrator/contributor question management."""

from datetime import UTC, datetime
from uuid import UUID

from sqlmodel import Session, select

from app.core.roles import UserRole
from app.models.answer_option import AnswerOption
from app.models.category import Category
from app.models.certification import Certification
from app.models.question import Question
from app.models.question_image import QuestionImage
from app.models.question_version import QuestionVersion
from app.models.rubric_criterion import RubricCriterion
from app.models.text_answer_key import TextAnswerKey
from app.models.user import User
from app.schemas.admin_question import (
    QuestionDraftCreate,
    QuestionDraftEdit,
)
from app.services.admin_question_contracts import (
    CreatedQuestionDraft as CreatedQuestionDraft,
)
from app.services.admin_question_contracts import (
    CreatedQuestionDraftReceipt as CreatedQuestionDraftReceipt,
)
from app.services.admin_question_contracts import (
    QuestionBankCriterion as QuestionBankCriterion,
)
from app.services.admin_question_contracts import (
    QuestionBankDetails as QuestionBankDetails,
)
from app.services.admin_question_contracts import (
    QuestionBankImage as QuestionBankImage,
)
from app.services.admin_question_contracts import (
    QuestionBankNotAuthorizedError as QuestionBankNotAuthorizedError,
)
from app.services.admin_question_contracts import (
    QuestionBankNotFoundError as QuestionBankNotFoundError,
)
from app.services.admin_question_contracts import (
    QuestionBankOption as QuestionBankOption,
)
from app.services.admin_question_contracts import (
    QuestionDraftNotEditableError as QuestionDraftNotEditableError,
)
from app.services.admin_question_contracts import (
    QuestionDraftNotPublishableError as QuestionDraftNotPublishableError,
)
from app.services.admin_question_contracts import (
    QuestionDraftNotRejectableError as QuestionDraftNotRejectableError,
)
from app.services.admin_question_contracts import (
    QuestionDraftScopeError as QuestionDraftScopeError,
)
from app.services.admin_question_contracts import (
    QuestionEditPreconditionRequiredError as QuestionEditPreconditionRequiredError,
)
from app.services.admin_question_contracts import (
    QuestionPublishedRevisionForbiddenError as QuestionPublishedRevisionForbiddenError,
)
from app.services.admin_question_contracts import (
    QuestionReviewTransitionError as QuestionReviewTransitionError,
)
from app.services.admin_question_contracts import (
    QuestionRubricTotalMismatchError as QuestionRubricTotalMismatchError,
)
from app.services.admin_question_read_service import (
    _latest_version,
    _load_rubric_criteria,
    _question_visible_to_actor,
)
from app.services.admin_question_read_service import (
    get_question_bank_details as get_question_bank_details,
)
from app.services.question_lock import lock_question
from app.services.question_revision import question_revision_matches

# The permitted default for short-answer drafts that omit an explicit
# rubric: one criterion at one point, matching the implicit per-question
# value the rest of the grading pipeline already assumes.
DEFAULT_SHORT_ANSWER_RUBRIC: tuple[tuple[str, int], ...] = (("Correct response", 1),)


def _resolved_rubric(
    payload: QuestionDraftCreate | QuestionDraftEdit,
    *,
    existing_criteria: list[RubricCriterion] | None = None,
) -> tuple[list[tuple[str, int]], int, str | None]:
    """Validate and resolve a written question's rubric.

    Returns (criteria, max_points, criteria_markdown). The version's total
    is the criterion sum; an explicit max_points must match it (AC2).
    Editing without a new rubric keeps the existing criteria (AC6: never
    silently erase authored criteria).
    """
    if payload.rubric is not None:
        criteria = [(criterion.name, criterion.points) for criterion in payload.rubric]
        markdown = payload.criteria_markdown
    elif existing_criteria:
        criteria = [
            (criterion.name, criterion.points) for criterion in existing_criteria
        ]
        markdown = payload.criteria_markdown
    else:
        criteria = list(DEFAULT_SHORT_ANSWER_RUBRIC)
        markdown = payload.criteria_markdown

    total = sum(points for _, points in criteria)

    if payload.max_points is not None and payload.max_points != total:
        raise QuestionRubricTotalMismatchError(
            f"max_points ({payload.max_points}) must equal the sum of the "
            f"criterion points ({total})"
        )

    return criteria, total, markdown


def _persist_written_answer_key(
    session: Session,
    version_id: UUID,
    expected_answer: str | None,
    criteria: list[tuple[str, int]],
    max_points: int,
    criteria_markdown: str | None,
) -> None:
    """Store the model answer, the rubric criteria and the total."""
    session.add(
        TextAnswerKey(
            question_version_id=version_id,
            expected_answer=expected_answer,
            max_points=max_points,
            criteria_markdown=criteria_markdown,
        )
    )

    for position, (name, points) in enumerate(criteria, start=1):
        session.add(
            RubricCriterion(
                question_version_id=version_id,
                position=position,
                name=name,
                points=points,
            )
        )

    session.flush()


def _persist_answer_payload(
    session: Session,
    version_id: UUID,
    payload: QuestionDraftCreate | QuestionDraftEdit,
    *,
    existing_criteria: list[RubricCriterion] | None = None,
) -> None:
    """Stage answer records without owning the transaction."""
    if payload.question_type == "multiple_choice":
        for position, option in enumerate(payload.options, start=1):
            session.add(
                AnswerOption(
                    question_version_id=version_id,
                    option_text=option.option_text,
                    is_correct=option.is_correct,
                    position=position,
                )
            )
        return

    criteria, max_points, criteria_markdown = _resolved_rubric(
        payload,
        existing_criteria=existing_criteria,
    )

    _persist_written_answer_key(
        session,
        version_id,
        payload.expected_answer,
        criteria,
        max_points,
        criteria_markdown,
    )


def _resolve_ai_assistance(
    payload: QuestionDraftCreate | QuestionDraftEdit,
    previous: QuestionVersion | None = None,
) -> bool:
    """Resolve the version-pinned short-answer AI preference."""
    if payload.question_type != "short_answer":
        return False

    if payload.ai_assistance_enabled is not None:
        return payload.ai_assistance_enabled

    if previous is not None and previous.question_type == "short_answer":
        return previous.ai_assistance_enabled

    return True


def add_question_draft(
    session: Session,
    payload: QuestionDraftCreate,
    *,
    actor_id: UUID,
) -> CreatedQuestionDraft:
    """Add one pending Draft question without committing the transaction."""

    _validate_question_scope(
        session,
        payload,
    )

    question = Question(
        certification_id=payload.certification_id,
        category_id=payload.category_id,
        difficulty=payload.difficulty,
        created_by_id=actor_id,
    )

    version = QuestionVersion(
        question_id=question.id,
        version_number=1,
        question_text=payload.question_text,
        question_type=payload.question_type,
        allows_multiple_answers=(payload.allows_multiple_answers),
        ai_assistance_enabled=_resolve_ai_assistance(payload),
        explanation=payload.explanation,
        review_status="pending",
        publication_status="draft",
        is_flagged=False,
        submitted_by_id=actor_id,
    )

    session.add(question)
    session.flush()

    session.add(version)
    session.flush()

    _persist_answer_payload(
        session,
        version.id,
        payload,
    )

    # Surface child-record constraints while remaining transaction-neutral.
    session.flush()

    return CreatedQuestionDraft(
        question_id=question.id,
        question_version_id=(version.id),
        version_number=(version.version_number),
        review_status=(version.review_status),
        publication_status=(version.publication_status),
    )


def create_question_draft(
    session: Session,
    payload: QuestionDraftCreate,
    *,
    actor_id: UUID,
) -> CreatedQuestionDraftReceipt:
    """Create one Draft using the normal single-question transaction."""

    try:
        created = add_question_draft(
            session,
            payload,
            actor_id=actor_id,
        )
        # Read the database-normalized timestamp while the new row is still
        # private to this transaction. Never substitute a later revision.
        last_updated = session.exec(
            select(QuestionVersion.submitted_at).where(
                QuestionVersion.id == created.question_version_id
            )
        ).one()
        receipt = CreatedQuestionDraftReceipt(
            question_id=created.question_id,
            question_version_id=created.question_version_id,
            version_number=created.version_number,
            review_status=created.review_status,
            publication_status=created.publication_status,
            last_updated=last_updated,
        )
        session.commit()

    except Exception:
        session.rollback()
        raise

    return receipt


def edit_question_draft(
    session: Session,
    question_id: UUID,
    payload: QuestionDraftEdit,
    *,
    actor: User,
    edit_revision: str | None = None,
    require_revision: bool = False,
) -> QuestionBankDetails:
    question = lock_question(session, question_id)

    if question is None or not _question_visible_to_actor(
        question,
        actor,
    ):
        raise QuestionBankNotFoundError("Question not found")

    version = _latest_version(
        session,
        question.id,
    )

    _validate_edit_preconditions(
        version,
        actor=actor,
        edit_revision=edit_revision,
        require_revision=require_revision,
    )

    if version.publication_status == "active":
        return _create_published_revision(
            session,
            question=question,
            active_version=version,
            payload=payload,
            actor=actor,
        )

    if version.publication_status != "draft":
        raise QuestionDraftNotEditableError(
            "Only draft or active questions can be edited"
        )

    _validate_category_scope(
        session,
        certification_id=(question.certification_id),
        category_id=payload.category_id,
    )

    actor_id = actor.id
    submitted_at = datetime.now(UTC)

    try:
        question.category_id = payload.category_id
        question.difficulty = payload.difficulty

        version.question_text = payload.question_text
        version.ai_assistance_enabled = _resolve_ai_assistance(payload, version)
        version.question_type = payload.question_type
        version.allows_multiple_answers = payload.allows_multiple_answers
        version.explanation = payload.explanation

        # A returned draft remains in rework until it is resubmitted.
        # Retain the reviewer and timestamp alongside the current feedback.
        returned_for_changes = version.review_status == "pending" and bool(
            (version.review_note or "").strip()
        )
        version.review_status = "pending"
        version.publication_status = "draft"
        version.submitted_by_id = actor_id
        version.submitted_at = submitted_at
        if not returned_for_changes:
            version.reviewed_by_id = None
            version.reviewed_at = None
            version.review_note = None

        _replace_draft_answer_payload(
            session,
            version,
            payload,
        )

        # Materialize our own saved snapshot before releasing the question lock.
        session.flush()
        detail = get_question_bank_details(session, question.id, actor=actor)
        session.commit()

    except Exception:
        session.rollback()
        raise

    return detail


def _validate_edit_preconditions(
    version: QuestionVersion,
    *,
    actor: User,
    edit_revision: str | None,
    require_revision: bool,
) -> None:
    """Validate edit permissions and revision under the question lock."""
    if version.publication_status == "active" and actor.role != UserRole.ADMINISTRATOR:
        raise QuestionPublishedRevisionForbiddenError(
            "Only administrators can revise published questions"
        )

    if version.publication_status == "draft" and version.review_status != "pending":
        raise QuestionDraftNotEditableError(
            "Only pending drafts can be edited; wait for review or requested changes"
        )

    # Preserve existing permission/not-editable responses before requiring a
    # precondition. Internal service callers retain their existing contract.
    if (
        require_revision
        and version.publication_status in {"draft", "active"}
        and not (edit_revision or "").strip()
    ):
        raise QuestionEditPreconditionRequiredError(
            "A question edit revision is required. Reload the question before saving."
        )

    # Compare only after locking the parent and refreshing the latest version.
    # Use the same datetime serialization as the management detail response.
    if not question_revision_matches(version, edit_revision):
        raise QuestionDraftNotEditableError(
            "This question has changed since you opened it. "
            "Review the latest version before saving your changes."
        )


def _replace_draft_answer_payload(
    session: Session,
    version: QuestionVersion,
    payload: QuestionDraftEdit,
) -> None:
    """Replace answer records within the caller's transaction."""
    existing_options = session.exec(
        select(AnswerOption).where(AnswerOption.question_version_id == version.id)
    ).all()

    for option in existing_options:
        session.delete(option)

    existing_key = session.exec(
        select(TextAnswerKey).where(TextAnswerKey.question_version_id == version.id)
    ).first()

    if existing_key is not None:
        session.delete(existing_key)

    # JHEP-121 AC6: a written-type edit that omits the rubric keeps the
    # previously authored criteria instead of silently erasing them.
    existing_criteria = _load_rubric_criteria(session, version.id)

    for criterion in existing_criteria:
        session.delete(criterion)

    session.flush()

    _persist_answer_payload(
        session,
        version.id,
        payload,
        existing_criteria=existing_criteria,
    )


def _create_published_revision(
    session: Session,
    *,
    question: Question,
    active_version: QuestionVersion,
    payload: QuestionDraftEdit,
    actor: User,
) -> QuestionBankDetails:
    if (
        payload.category_id != question.category_id
        or payload.difficulty != question.difficulty
    ):
        raise QuestionDraftScopeError(
            "Published revisions cannot change category or difficulty"
        )

    actor_id = actor.id

    revision = QuestionVersion(
        question_id=question.id,
        version_number=(active_version.version_number + 1),
        question_text=(payload.question_text),
        question_type=(payload.question_type),
        allows_multiple_answers=(payload.allows_multiple_answers),
        ai_assistance_enabled=_resolve_ai_assistance(payload, active_version),
        explanation=(payload.explanation),
        review_status="pending",
        publication_status="draft",
        is_flagged=False,
        submitted_by_id=actor_id,
    )

    try:
        session.add(revision)
        session.flush()

        carried_criteria = (
            _load_rubric_criteria(session, active_version.id)
            if payload.question_type != "multiple_choice" and payload.rubric is None
            else None
        )

        _persist_answer_payload(
            session,
            revision.id,
            payload,
            existing_criteria=carried_criteria,
        )

        images = session.exec(
            select(QuestionImage)
            .where(QuestionImage.question_version_id == active_version.id)
            .order_by(QuestionImage.position)
        ).all()

        for image in images:
            session.add(
                QuestionImage(
                    question_version_id=(revision.id),
                    storage_key=(image.storage_key),
                    alt_text=(image.alt_text),
                    media_type=(image.media_type),
                    position=(image.position),
                )
            )

        # Materialize our own saved snapshot before releasing the question lock.
        session.flush()
        detail = get_question_bank_details(session, question.id, actor=actor)
        session.commit()

    except Exception:
        session.rollback()
        raise

    return detail


def _check_review_revision(
    version: QuestionVersion, observed_revision: str | None
) -> None:
    if not question_revision_matches(version, observed_revision):
        raise QuestionReviewTransitionError(
            "This question has changed since you opened it. Reload its details before reviewing."
        )


def submit_question_for_review(
    session: Session,
    question_id: UUID,
    *,
    actor: User,
    observed_revision: str | None = None,
) -> QuestionBankDetails:
    """Submit an owned contributor draft; never publish during submission.

    Administrators may resubmit their own previously returned drafts to
    recover legacy review records, but otherwise use direct publication.
    """
    question = lock_question(session, question_id)

    if question is None:
        raise QuestionBankNotFoundError("Question not found")

    if question.created_by_id != actor.id or actor.role not in (
        UserRole.CONTRIBUTOR,
        UserRole.ADMINISTRATOR,
    ):
        raise QuestionBankNotAuthorizedError("You can only submit your own questions")

    version = _latest_version(session, question.id)
    if actor.role == UserRole.ADMINISTRATOR and not (
        version.publication_status == "draft"
        and version.review_status == "pending"
        and (version.review_note or "").strip()
    ):
        raise QuestionBankNotAuthorizedError(
            "Administrators can only resubmit their own returned drafts"
        )

    if version.publication_status != "draft" or version.review_status != "pending":
        raise QuestionReviewTransitionError(
            "Only pending draft questions can be submitted for review"
        )

    _check_review_revision(version, observed_revision)

    version.review_status = "submitted"
    version.submitted_by_id = actor.id
    version.submitted_at = datetime.now(UTC)
    # Resubmission closes the current rework round, not a draft save.
    version.reviewed_by_id = None
    version.reviewed_at = None
    version.review_note = None

    session.add(version)
    session.commit()

    return get_question_bank_details(session, question.id, actor=actor)


def start_question_review(
    session: Session,
    question_id: UUID,
    *,
    actor: User,
    observed_revision: str | None = None,
) -> QuestionBankDetails:
    """JHEP-119 AC2: an Administrator starts the review — Submitted ->
    In Review, stamped with the reviewer (the DB constraint requires a
    reviewer on non-pending states)."""
    if actor.role != UserRole.ADMINISTRATOR:
        raise QuestionBankNotAuthorizedError("Only Administrators can start a review")

    question = lock_question(session, question_id)

    if question is None:
        raise QuestionBankNotFoundError("Question not found")

    version = _latest_version(session, question.id)

    if version.publication_status != "draft" or version.review_status != "submitted":
        raise QuestionReviewTransitionError("Only submitted questions can enter review")

    _check_review_revision(version, observed_revision)

    version.review_status = "in_review"
    version.reviewed_by_id = actor.id
    version.reviewed_at = datetime.now(UTC)

    session.add(version)
    session.commit()

    return get_question_bank_details(session, question.id, actor=actor)


def request_question_changes(
    session: Session,
    question_id: UUID,
    *,
    actor: User,
    review_note: str,
    observed_revision: str | None = None,
) -> QuestionBankDetails:
    """JHEP-119 AC3: from In Review, return the question to the author's
    editable Draft with the required reason kept as feedback. The
    review state resets to pending — resubmittable after rework."""
    if actor.role != UserRole.ADMINISTRATOR:
        raise QuestionBankNotAuthorizedError("Only Administrators can request changes")

    question = lock_question(session, question_id)

    if question is None:
        raise QuestionBankNotFoundError("Question not found")

    version = _latest_version(session, question.id)

    if version.publication_status != "draft" or version.review_status != "in_review":
        raise QuestionReviewTransitionError(
            "Only in-review questions can have changes requested"
        )

    _check_review_revision(version, observed_revision)

    version.review_status = "pending"
    version.publication_status = "draft"
    version.review_note = review_note
    version.reviewed_by_id = actor.id
    version.reviewed_at = datetime.now(UTC)

    session.add(version)
    session.commit()

    return get_question_bank_details(session, question.id, actor=actor)


def publish_question_draft(
    session: Session,
    question_id: UUID,
    *,
    actor: User,
    observed_revision: str | None = None,
) -> QuestionBankDetails:
    question = lock_question(session, question_id)

    if question is None:
        raise QuestionBankNotFoundError("Question not found")

    version = _latest_version(
        session,
        question.id,
    )

    # JHEP-119: publish accepts the review-workflow source (in_review)
    # and keeps the admin-authored direct path (pending/draft) — one
    # publishing implementation (the scope boundary).
    if version.publication_status != "draft" or version.review_status not in (
        "pending",
        "in_review",
    ):
        raise QuestionDraftNotPublishableError(
            "Only pending draft or in-review questions can be published"
        )

    if version.review_status == "pending" and (version.review_note or "").strip():
        raise QuestionDraftNotPublishableError(
            "Questions with requested changes must be resubmitted before publication"
        )

    _check_review_revision(version, observed_revision)

    actor_id = actor.id

    reviewed_at = datetime.now(UTC)

    active_version = session.exec(
        select(QuestionVersion)
        .where(
            QuestionVersion.question_id == question.id,
            QuestionVersion.publication_status == "active",
        )
        .execution_options(populate_existing=True)
    ).first()

    try:
        if active_version is not None:
            active_version.publication_status = "retired"

            session.add(active_version)

            session.flush()

        version.reviewed_by_id = actor_id
        version.reviewed_at = reviewed_at
        version.review_note = None

        version.review_status = "approved"
        version.publication_status = "active"

        session.add(version)

        session.commit()

    except Exception:
        session.rollback()
        raise

    return get_question_bank_details(
        session,
        question.id,
        actor=actor,
    )


def reject_question_draft(
    session: Session,
    question_id: UUID,
    *,
    actor: User,
    review_note: str,
    observed_revision: str | None = None,
) -> QuestionBankDetails:
    question = lock_question(session, question_id)

    if question is None:
        raise QuestionBankNotFoundError("Question not found")

    version = _latest_version(
        session,
        question.id,
    )

    # JHEP-119 AC3/AC4: Reject applies to submitted AND in-review
    # questions (the admin-authored pending/draft path keeps the direct
    # publish instead), and the outcome is TERMINAL: publication_status
    # becomes 'inactive' — retained, never silently reactivated by
    # editing (the old "edit resets a rejected draft" behavior violated
    # AC4 and is removed; see the test updates in this PR).
    if version.publication_status != "draft" or version.review_status not in (
        "submitted",
        "in_review",
    ):
        raise QuestionDraftNotRejectableError(
            "Only submitted or in-review questions can be rejected"
        )

    _check_review_revision(version, observed_revision)

    actor_id = actor.id

    reviewed_at = datetime.now(UTC)

    try:
        version.reviewed_by_id = actor_id
        version.reviewed_at = reviewed_at
        version.review_note = review_note

        version.review_status = "rejected"
        version.publication_status = "inactive"

        session.add(version)

        session.commit()

    except Exception:
        session.rollback()
        raise

    return get_question_bank_details(
        session,
        question.id,
        actor=actor,
    )


def _validate_question_scope(
    session: Session,
    payload: QuestionDraftCreate,
) -> None:
    certification = session.get(
        Certification,
        payload.certification_id,
    )

    if certification is None:
        raise QuestionDraftScopeError("Certification not found")

    _validate_category_scope(
        session,
        certification_id=(payload.certification_id),
        category_id=(payload.category_id),
    )


def _validate_category_scope(
    session: Session,
    *,
    certification_id: UUID,
    category_id: UUID | None,
) -> None:
    if category_id is None:
        return

    category = session.get(
        Category,
        category_id,
    )

    if category is None:
        raise QuestionDraftScopeError("Category not found")

    if category.certification_id != certification_id:
        raise QuestionDraftScopeError(
            "Category does not belong to the selected certification"
        )
