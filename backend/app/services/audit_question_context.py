"""Resolve allowlisted CURRENT question context on the admin read path."""

from sqlalchemy import select as sa_select
from sqlmodel import Session, col, select

from app.models.category import Category
from app.models.certification import Certification
from app.models.question import Question
from app.models.question_version import QuestionVersion
from app.schemas.audit_log import AuditLogPage, AuditTargetType


def resolve_question_context(session: Session, page: AuditLogPage) -> AuditLogPage:
    """One bounded query; never select question text, answers, or review notes."""
    question_ids = {
        item.target_id
        for item in page.items
        if item.target_type == AuditTargetType.QUESTION and item.target_id is not None
    }
    if not question_ids:
        return page

    latest_type = (
        sa_select(col(QuestionVersion.question_type))
        .where(col(QuestionVersion.question_id) == col(Question.id))
        .order_by(col(QuestionVersion.version_number).desc())
        .limit(1)
        .correlate(Question)
        .scalar_subquery()
    )
    statement = (
        select(Question.id, Certification.name, Category.name, latest_type)
        .select_from(Question)
        .join(Certification, col(Question.certification_id) == col(Certification.id))
        .outerjoin(Category, col(Question.category_id) == col(Category.id))
        .where(col(Question.id).in_(question_ids))
    )
    context = {
        question_id: {
            "question_certification_name": certification,
            "question_category_name": category,
            "question_current_type": question_type,
        }
        for question_id, certification, category, question_type in session.exec(
            statement
        ).all()
    }
    items = [
        item.model_copy(update=context.get(item.target_id, {}))
        if item.target_type == AuditTargetType.QUESTION and item.target_id in context
        else item
        for item in page.items
    ]
    return page.model_copy(update={"items": items})
