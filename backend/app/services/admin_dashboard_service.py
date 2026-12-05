"""Administrator dashboard overview KPIs (JHEP-115).

One read-only aggregate endpoint for the four KPI cards, the
Requires Attention panel and the Completed-Attempts-by-Exam table.

- Registered Learners (AC2): all-time current count of accounts whose
  role is Learner or Contributor — includes unverified and inactive
  accounts; administrators are excluded.
- Completed Attempts / Participating Learners (AC3/AC4): the
  period/exam-filtered set of finalized attempts (`status='submitted'`,
  window on `submitted_at` in UTC, inclusive). Every retake is its own
  attempt row; duplicate final submissions never rewrote one, so no
  de-duplication is needed.
- Pending Question Reviews (AC5): a current snapshot of distinct
  questions whose latest version is `submitted` or `in_review`
  (JHEP-119 lifecycle), with a breakdown that sums to the total.
- Attempts table (AC6): finalized attempts grouped by exam, highest
  count first; the rows sum to Completed Attempts under the same
  filters. Attempts without an exam id (JHEP-203 legacy rows) group
  under a labelled row.
- Question correct-answer rates (JHEP-117): per multiple-choice question
  version, only grades from completed attempts in the same filtered
  set. Correct + Incorrect/Unanswered = the eligible total; zero total
  is N/A and fewer than ten eligible responses is a limited sample.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import func
from sqlmodel import Session, select

from app.core.roles import UserRole
from app.models.exam_attempt import ExamAttempt
from app.models.exam_question_grade import ExamQuestionGrade
from app.models.exam_response import ExamResponse
from app.models.exam_result import ExamResult
from app.models.practice_exam import PracticeExam
from app.models.question_version import QuestionVersion
from app.models.user import User


class DashboardPeriodError(ValueError):
    """The requested reporting period/date range is invalid."""


Period = Literal["7", "30", "90", "all"]


@dataclass(frozen=True)
class DashboardOverview:
    registered_learners: int

    completed_attempts: int
    participating_learners: int

    pending_question_reviews: int
    review_breakdown_submitted: int
    review_breakdown_in_review: int

    attempts_by_exam: list[dict]

    filters: dict


LEGACY_EXAM_ROW_TITLE = "Legacy (earlier exams)"


def _window(period: str, from_date: str | None, to_date: str | None) -> tuple:
    """Resolve the inclusive UTC final-submission window (AC7)."""
    now = datetime.now(UTC)

    if period == "all" and from_date is None and to_date is None:
        return (None, None)

    if period == "custom":
        try:
            start = datetime.combine(
                datetime.strptime(from_date, "%Y-%m-%d"), time.min, tzinfo=UTC
            )
            end = datetime.combine(
                datetime.strptime(to_date, "%Y-%m-%d"), time.max, tzinfo=UTC
            )
        except (TypeError, ValueError) as exc:
            raise DashboardPeriodError(
                "Custom dates require ISO dates as YYYY-MM-DD"
            ) from exc

        if end < start:
            raise DashboardPeriodError("The end date must not be before the start date")

        return (start, end)

    if period not in ("7", "30", "90"):
        raise DashboardPeriodError("period must be 7, 30, 90, all or custom")

    start = datetime.combine(
        (now - timedelta(days=int(period) - 1)).date(), time.min, tzinfo=UTC
    )
    return (start, None)


def _completed_attempt_filters(
    window: tuple,
    exam_id: UUID | None,
) -> list:
    """Shared scope for completed-attempt reporting."""
    conditions = [ExamAttempt.status == "submitted"]

    start, end = window

    if start is not None:
        conditions.append(ExamAttempt.submitted_at >= start)

    if end is not None:
        conditions.append(ExamAttempt.submitted_at <= end)

    if exam_id is not None:
        conditions.append(ExamAttempt.practice_exam_id == exam_id)

    return conditions


def _pending_question_reviews(
    session: Session,
) -> tuple[int, int, int]:
    """Count distinct latest-version review states in SQL."""
    latest_number = (
        select(
            QuestionVersion.question_id.label("question_id"),
            func.max(QuestionVersion.version_number).label("max_version"),
        )
        .group_by(QuestionVersion.question_id)
        .subquery()
    )

    rows = session.exec(
        select(
            QuestionVersion.review_status,
            func.count(QuestionVersion.id),
        )
        .join(
            latest_number,
            latest_number.c.question_id == QuestionVersion.question_id,
        )
        .where(
            QuestionVersion.version_number == latest_number.c.max_version,
            QuestionVersion.review_status.in_(["submitted", "in_review"]),
        )
        .group_by(QuestionVersion.review_status)
    ).all()

    counts = dict(rows)
    submitted = counts.get("submitted", 0)
    in_review = counts.get("in_review", 0)

    return submitted + in_review, submitted, in_review


def _attempt_overview(
    session: Session,
    window: tuple,
    exam_id: UUID | None,
) -> tuple[int, int, list[dict]]:
    """Aggregate completed attempts and distinct learners in one snapshot."""
    completed = (
        select(
            ExamAttempt.id,
            ExamAttempt.user_id,
            ExamAttempt.practice_exam_id,
        )
        .where(*_completed_attempt_filters(window, exam_id))
        .cte("completed_attempts")
    )

    participating = (
        select(func.count(completed.c.user_id.distinct()))
        .select_from(completed)
        .scalar_subquery()
    )

    rows = session.exec(
        select(
            completed.c.practice_exam_id,
            PracticeExam.name,
            func.count(completed.c.id),
            participating,
        )
        .select_from(completed)
        .outerjoin(
            PracticeExam,
            PracticeExam.id == completed.c.practice_exam_id,
        )
        .group_by(
            completed.c.practice_exam_id,
            PracticeExam.name,
        )
    ).all()

    table = []
    total = 0
    learners = 0

    for practice_exam_id, name, count, distinct_learners in rows:
        total += count
        learners = distinct_learners

        title = (
            LEGACY_EXAM_ROW_TITLE
            if practice_exam_id is None
            else name
            if name is not None
            else "Unavailable"
        )

        table.append(
            {
                "exam_id": (
                    str(practice_exam_id) if practice_exam_id is not None else None
                ),
                "title": title,
                "count": count,
            }
        )

    table.sort(key=lambda item: item["count"], reverse=True)

    return total, learners, table


def dashboard_overview(
    session: Session,
    *,
    period: str = "30",
    from_date: str | None = None,
    to_date: str | None = None,
    exam_id: UUID | None = None,
) -> DashboardOverview:
    """Assemble the whole overview in one read-only pass."""
    window = _window(period, from_date, to_date)
    completed, participating, attempts_by_exam = _attempt_overview(
        session, window, exam_id
    )

    registered_learners = session.exec(
        select(func.count(User.id)).where(
            User.role.in_([UserRole.LEARNER.value, UserRole.CONTRIBUTOR.value])
        )
    ).one()

    total_reviews, breakdown_submitted, breakdown_in_review = _pending_question_reviews(
        session
    )

    return DashboardOverview(
        registered_learners=registered_learners,
        completed_attempts=completed,
        participating_learners=participating,
        pending_question_reviews=total_reviews,
        review_breakdown_submitted=breakdown_submitted,
        review_breakdown_in_review=breakdown_in_review,
        attempts_by_exam=attempts_by_exam,
        filters={
            "period": period,
            "from": from_date,
            "to": to_date,
            "exam_id": str(exam_id) if exam_id else None,
        },
    )


LIMITED_SAMPLE_THRESHOLD = 10
RATE_ELIGIBLE_OUTCOMES = ("correct", "incorrect", "unanswered")


@dataclass(frozen=True)
class QuestionAnswerRate:
    question_id: UUID
    question_version_id: UUID
    version_number: int
    question_preview: str
    responses: int
    correct: int
    incorrect_or_unanswered: int
    correct_rate: float | None
    limited_sample: bool


def question_answer_rates(
    session: Session,
    *,
    period: str = "30",
    from_date: str | None = None,
    to_date: str | None = None,
    exam_id: UUID | None = None,
    search: str | None = None,
) -> list[QuestionAnswerRate]:
    """Per-version multiple-choice correct-answer rates (JHEP-117).

    AC1: grades from completed attempts only (the same filtered set as
    the JHEP-115 overview); each attempt counts once per question, so
    retakes count separately.
    AC2: correct = full-credit rows (the strict multi-select match lives
    in JHEP-35's grader); incorrect/unanswered = zero-credit rows.
    AC3: correct + incorrect/unanswered == the eligible total.
    AC5: the pinned version row is reported, so historical versions stay
    attached to their original results.
    """
    window = _window(period, from_date, to_date)

    rows = session.exec(
        select(
            ExamQuestionGrade.question_id,
            QuestionVersion.id,
            QuestionVersion.version_number,
            QuestionVersion.question_text,
            func.count(ExamQuestionGrade.id),
            func.count(ExamQuestionGrade.id).filter(
                ExamQuestionGrade.outcome == "correct"
            ),
        )
        .select_from(ExamQuestionGrade)
        .join(
            ExamAttempt,
            ExamAttempt.id == ExamQuestionGrade.attempt_id,
        )
        .join(
            QuestionVersion,
            QuestionVersion.id == ExamQuestionGrade.question_version_id,
        )
        .where(
            *_completed_attempt_filters(window, exam_id),
            ExamQuestionGrade.outcome.in_(RATE_ELIGIBLE_OUTCOMES),
        )
        .group_by(
            ExamQuestionGrade.question_id,
            QuestionVersion.id,
            QuestionVersion.version_number,
            QuestionVersion.question_text,
        )
    ).all()

    normalized_search = search.strip().lower() if search else None

    rates: list[QuestionAnswerRate] = []

    for (
        question_id,
        version_id,
        version_number,
        question_text,
        total,
        correct,
    ) in rows:
        preview = question_text[:160]

        if normalized_search and normalized_search not in preview.lower():
            continue

        rates.append(
            QuestionAnswerRate(
                question_id=question_id,
                question_version_id=version_id,
                version_number=version_number,
                question_preview=preview,
                responses=total,
                correct=correct,
                incorrect_or_unanswered=total - correct,
                correct_rate=(round(correct * 100.0 / total, 2) if total > 0 else None),
                limited_sample=0 < total < LIMITED_SAMPLE_THRESHOLD,
            )
        )

    rates.sort(key=lambda item: (item.correct_rate or 0.0, item.responses))
    return rates


def _pending_grading_exists():
    """Identify attempts still holding submitted, ungraded text answers."""
    return (
        select(ExamQuestionGrade.id)
        .select_from(ExamQuestionGrade)
        .join(
            ExamResponse,
            (ExamResponse.attempt_id == ExamQuestionGrade.attempt_id)
            & (
                ExamResponse.question_version_id
                == ExamQuestionGrade.question_version_id
            ),
        )
        .where(
            ExamQuestionGrade.attempt_id == ExamAttempt.id,
            ExamQuestionGrade.outcome == "ungraded",
            ExamResponse.is_submitted.is_(True),
            ExamResponse.text_response.is_not(None),
            ExamResponse.text_response != "",
        )
        .correlate(ExamAttempt)
        .exists()
    )


def _exam_performance_rows(
    session: Session,
    window: tuple,
    exam_id: UUID | None,
):
    """Aggregate scores and grading state in a single database snapshot."""
    finalized = ExamResult.id.is_not(None) & ~_pending_grading_exists()

    statement = (
        select(
            ExamAttempt.practice_exam_id,
            PracticeExam.name,
            func.count(ExamAttempt.id),
            func.count(ExamAttempt.id).filter(finalized),
            func.count(ExamAttempt.id).filter(finalized, ExamResult.passed.is_(True)),
            func.coalesce(
                func.sum(ExamResult.score_pct).filter(finalized),
                0,
            ),
        )
        .select_from(ExamAttempt)
        .outerjoin(
            ExamResult,
            ExamResult.attempt_id == ExamAttempt.id,
        )
        .outerjoin(
            PracticeExam,
            PracticeExam.id == ExamAttempt.practice_exam_id,
        )
        .where(*_completed_attempt_filters(window, exam_id))
        .group_by(
            ExamAttempt.practice_exam_id,
            PracticeExam.name,
        )
    )

    return session.exec(statement).all()


@dataclass(frozen=True)
class ExamPerformanceEntry:
    """One by-exam row of the exam-performance report (JHEP-116)."""

    exam_id: UUID | None
    title: str
    graded_attempts: int
    pass_count: int
    fail_count: int
    pass_rate: float | None
    fail_rate: float | None
    average_score_pct: float | None
    limited_sample: bool


@dataclass(frozen=True)
class ExamPerformance:
    graded_attempts: int
    average_score_pct: float | None
    pass_count: int
    fail_count: int
    pass_rate: float | None
    fail_rate: float | None
    pending_grading: int
    by_exam: list[ExamPerformanceEntry]
    filters: dict


def exam_performance(
    session: Session,
    *,
    period: str = "30",
    from_date: str | None = None,
    to_date: str | None = None,
    exam_id: UUID | None = None,
    search: str | None = None,
) -> ExamPerformance:
    """JHEP-116: final scores and pass rates per practice exam.

    AC2: only completed attempts with a valid final result count toward
    score/pass/fail; attempts still holding ungraded written answers are
    reported separately as Pending Grading.
    AC3: pass/fail counts sum to Graded Attempts; rates divide by Graded
    Attempts; Average Score is the mean of each attempt's stored final
    percentage.
    AC4: ``ExamResult`` rows carry each attempt's own snapshot score and
    threshold, so later threshold changes never rewrite older outcomes.
    AC6: zero graded attempts yield real zeros and N/A rates.
    """
    window = _window(period, from_date, to_date)
    rows = _exam_performance_rows(session, window, exam_id)

    graded = 0
    passed = 0
    failed = 0
    pending = 0
    score_total = Decimal(0)

    by_exam: list[ExamPerformanceEntry] = []

    for (
        practice_exam_id,
        exam_title,
        total,
        entry_graded,
        entry_pass,
        entry_score_sum,
    ) in rows:
        pending += total - entry_graded

        if not entry_graded:
            continue

        entry_fail = entry_graded - entry_pass

        graded += entry_graded
        passed += entry_pass
        failed += entry_fail

        entry_score_total = Decimal(str(entry_score_sum))
        score_total += entry_score_total

        title = (
            LEGACY_EXAM_ROW_TITLE
            if practice_exam_id is None
            else (exam_title if exam_title is not None else "Unavailable")
        )

        by_exam.append(
            ExamPerformanceEntry(
                exam_id=practice_exam_id,
                title=title,
                graded_attempts=entry_graded,
                pass_count=entry_pass,
                fail_count=entry_fail,
                pass_rate=round(entry_pass * 100.0 / entry_graded, 1),
                fail_rate=round(entry_fail * 100.0 / entry_graded, 1),
                average_score_pct=round(float(entry_score_total / entry_graded), 1),
                limited_sample=(0 < entry_graded < LIMITED_SAMPLE_THRESHOLD),
            )
        )

    normalized_search = search.strip().lower() if search else None
    if normalized_search:
        by_exam = [
            entry for entry in by_exam if normalized_search in entry.title.lower()
        ]

    by_exam.sort(key=lambda entry: entry.graded_attempts, reverse=True)

    average_score = round(float(score_total / graded), 1) if graded else None

    return ExamPerformance(
        graded_attempts=graded,
        average_score_pct=average_score,
        pass_count=passed,
        fail_count=failed,
        pass_rate=round(passed * 100.0 / graded, 1) if graded else None,
        fail_rate=round(failed * 100.0 / graded, 1) if graded else None,
        pending_grading=pending,
        by_exam=by_exam,
        filters={
            "period": period,
            "from": from_date,
            "to": to_date,
            "exam_id": str(exam_id) if exam_id else None,
        },
    )
