"""Read operations for administrative question management."""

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
from app.services.admin_question_contracts import (
    QuestionBankCriterion,
    QuestionBankDetails,
    QuestionBankImage,
    QuestionBankNotFoundError,
    QuestionBankOption,
)
from app.services.media_url import resolve_media_url


def _load_rubric_criteria(
    session: Session,
    version_id: UUID,
) -> list[RubricCriterion]:
    return list(
        session.exec(
            select(RubricCriterion)
            .where(RubricCriterion.question_version_id == version_id)
            .order_by(RubricCriterion.position)
        )
    )


def _question_visible_to_actor(
    question: Question,
    actor: User,
) -> bool:
    if actor.role == UserRole.ADMINISTRATOR:
        return True

    return actor.role == UserRole.CONTRIBUTOR and question.created_by_id == actor.id


def _latest_version(
    session: Session,
    question_id: UUID,
) -> QuestionVersion:
    version = session.exec(
        select(QuestionVersion)
        .where(QuestionVersion.question_id == question_id)
        .order_by(QuestionVersion.version_number.desc())
        .execution_options(populate_existing=True)
    ).first()

    if version is None:
        raise QuestionBankNotFoundError("Question not found")

    return version


def get_question_bank_details(
    session: Session,
    question_id: UUID,
    *,
    actor: User,
) -> QuestionBankDetails:
    question = session.get(
        Question,
        question_id,
    )

    if question is None or not _question_visible_to_actor(
        question,
        actor,
    ):
        raise QuestionBankNotFoundError("Question not found")

    version = _latest_version(
        session,
        question.id,
    )

    certification = session.get(
        Certification,
        question.certification_id,
    )

    assert certification is not None

    category = (
        session.get(
            Category,
            question.category_id,
        )
        if (question.category_id is not None)
        else None
    )

    options: list[QuestionBankOption] = []

    expected_answer: str | None = None
    max_points: int | None = None
    criteria_markdown: str | None = None
    rubric: list[QuestionBankCriterion] = []

    if version.question_type == "multiple_choice":
        option_rows = session.exec(
            select(AnswerOption)
            .where(AnswerOption.question_version_id == version.id)
            .order_by(AnswerOption.position)
        ).all()

        options = [
            QuestionBankOption(
                position=(option.position),
                option_text=(option.option_text),
                is_correct=(option.is_correct),
            )
            for option in option_rows
        ]

    else:
        answer_key = session.exec(
            select(TextAnswerKey).where(TextAnswerKey.question_version_id == version.id)
        ).first()

        if answer_key is not None:
            expected_answer = answer_key.expected_answer
            max_points = answer_key.max_points
            criteria_markdown = answer_key.criteria_markdown
            rubric = [
                QuestionBankCriterion(
                    position=criterion.position,
                    name=criterion.name,
                    points=criterion.points,
                )
                for criterion in _load_rubric_criteria(session, version.id)
            ]

    image_rows = session.exec(
        select(QuestionImage)
        .where(QuestionImage.question_version_id == version.id)
        .order_by(QuestionImage.position)
    ).all()

    images = [
        QuestionBankImage(
            id=image.id,
            question_version_id=(image.question_version_id),
            position=image.position,
            alt_text=image.alt_text,
            media_type=image.media_type,
            url=resolve_media_url(image.storage_key),
        )
        for image in image_rows
        if image.media_type
        in {
            "image/png",
            "image/jpeg",
            "image/webp",
        }
    ]

    return QuestionBankDetails(
        question_id=question.id,
        question_version_id=(version.id),
        version_number=(version.version_number),
        certification_id=(question.certification_id),
        certification_name=(certification.name),
        category_id=(question.category_id),
        category_name=(category.name if category is not None else None),
        difficulty=(question.difficulty),
        question_text=(version.question_text),
        question_type=(version.question_type),
        allows_multiple_answers=(version.allows_multiple_answers),
        ai_assistance_enabled=(
            version.question_type == "short_answer" and version.ai_assistance_enabled
        ),
        explanation=(version.explanation),
        review_status=(version.review_status),
        publication_status=(version.publication_status),
        review_note=(version.review_note),
        is_flagged=(version.is_flagged),
        created_by_id=(question.created_by_id),
        submitted_by_id=(version.submitted_by_id),
        last_updated=(version.submitted_at),
        options=options,
        expected_answer=(expected_answer),
        max_points=max_points,
        criteria_markdown=criteria_markdown,
        rubric=rubric,
        images=images,
    )
