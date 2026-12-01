"""Administrator dashboard overview (JHEP-115).

AC1: every route below is Administrator-only; non-admins receive 403
and anonymous requests 401, enforced by the shared role dependency.
"""

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session

from app.api.deps import require_administrator
from app.db.session import get_session
from app.models.user import User
from app.schemas.admin_dashboard import (
    DashboardOverviewOut,
    ExamPerformanceOut,
    QuestionAnswerRateList,
)
from app.services.admin_dashboard_service import (
    DashboardPeriodError,
    dashboard_overview,
    exam_performance,
    question_answer_rates,
)

router = APIRouter(
    prefix="/admin/dashboard",
    dependencies=[Depends(require_administrator)],
)


@router.get("/overview", response_model=DashboardOverviewOut)
def dashboard_overview_endpoint(
    actor: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[Session, Depends(get_session)],
    period: str = Query(default="30"),
    from_date: str | None = Query(default=None, alias="from"),
    to_date: str | None = Query(default=None, alias="to"),
    exam_id: Annotated[UUID | None, Query()] = None,
) -> DashboardOverviewOut:
    """The four KPI cards, attention panel and attempts table in one call."""
    try:
        overview = dashboard_overview(
            session,
            period=period,
            from_date=from_date,
            to_date=to_date,
            exam_id=exam_id,
        )
    except DashboardPeriodError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "INVALID_PERIOD", "message": str(exc)},
        ) from exc

    return DashboardOverviewOut(
        registered_learners=overview.registered_learners,
        completed_attempts=overview.completed_attempts,
        participating_learners=overview.participating_learners,
        pending_question_reviews=overview.pending_question_reviews,
        review_breakdown={
            "submitted": overview.review_breakdown_submitted,
            "in_review": overview.review_breakdown_in_review,
        },
        attempts_by_exam=overview.attempts_by_exam,
        filters=overview.filters,
        generated_at=datetime.now(UTC),
    )


@router.get("/question-rates", response_model=QuestionAnswerRateList)
def question_answer_rates_endpoint(
    actor: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[Session, Depends(get_session)],
    period: str = Query(default="30"),
    from_date: str | None = Query(default=None, alias="from"),
    to_date: str | None = Query(default=None, alias="to"),
    exam_id: Annotated[UUID | None, Query()] = None,
    q: str | None = Query(default=None),
) -> QuestionAnswerRateList:
    """JHEP-117: per-version correct-answer rates for the Reports table."""
    try:
        rates = question_answer_rates(
            session,
            period=period,
            from_date=from_date,
            to_date=to_date,
            exam_id=exam_id,
            search=q,
        )
    except DashboardPeriodError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "INVALID_PERIOD", "message": str(exc)},
        ) from exc

    return QuestionAnswerRateList(
        items=[
            {
                "question_id": rate.question_id,
                "question_version_id": rate.question_version_id,
                "version_number": rate.version_number,
                "question_preview": rate.question_preview,
                "responses": rate.responses,
                "correct": rate.correct,
                "incorrect_or_unanswered": rate.incorrect_or_unanswered,
                "correct_rate": rate.correct_rate,
                "limited_sample": rate.limited_sample,
            }
            for rate in rates
        ],
        count=len(rates),
    )


@router.get("/exam-performance", response_model=ExamPerformanceOut)
def exam_performance_endpoint(
    actor: Annotated[
        User,
        Depends(require_administrator),
    ],
    session: Annotated[Session, Depends(get_session)],
    period: str = Query(default="30"),
    from_date: str | None = Query(default=None, alias="from"),
    to_date: str | None = Query(default=None, alias="to"),
    exam_id: Annotated[UUID | None, Query()] = None,
    q: str | None = Query(default=None),
) -> ExamPerformanceOut:
    """JHEP-116: final scores and pass rates per practice exam."""
    try:
        report = exam_performance(
            session,
            period=period,
            from_date=from_date,
            to_date=to_date,
            exam_id=exam_id,
            search=q,
        )
    except DashboardPeriodError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "INVALID_PERIOD", "message": str(exc)},
        ) from exc

    return ExamPerformanceOut(
        graded_attempts=report.graded_attempts,
        average_score_pct=report.average_score_pct,
        pass_count=report.pass_count,
        fail_count=report.fail_count,
        pass_rate=report.pass_rate,
        fail_rate=report.fail_rate,
        pending_grading=report.pending_grading,
        by_exam=[
            {
                "exam_id": entry.exam_id,
                "title": entry.title,
                "graded_attempts": entry.graded_attempts,
                "pass_count": entry.pass_count,
                "fail_count": entry.fail_count,
                "pass_rate": entry.pass_rate,
                "fail_rate": entry.fail_rate,
                "average_score_pct": entry.average_score_pct,
                "limited_sample": entry.limited_sample,
            }
            for entry in report.by_exam
        ],
        filters=report.filters,
        generated_at=datetime.now(UTC),
    )
