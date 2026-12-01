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


def _completed_attempt_rows(
    session: Session,
    window: tuple,
    exam_id: UUID | None,
) -> list[ExamAttempt]:
    statement = select(ExamAttempt).where(ExamAttempt.status == "submitted")

    start, end = window
    if start is not None:
        statement = statement.where(ExamAttempt.submitted_at >= start)
    if end is not None:
        statement = statement.where(ExamAttempt.submitted_at <= end)
    if exam_id is not None:
        statement = statement.where(ExamAttempt.practice_exam_id == exam_id)

    return list(session.exec(statement))


def _pending_question_reviews(
    session: Session,
) -> tuple[int, int, int]:
    """AC5: distinct questions whose latest version is submitted/in_review.

    Same latest-version pattern as the question bank query service; the
    breakdown always sums to the total.
    """
    latest_number = (
        select(
            QuestionVersion.question_id.label("question_id"),
            func.max(QuestionVersion.version_number).label("max_version"),
        )
        .group_by(QuestionVersion.question_id)
        .subquery()
    )

    rows = session.exec(
        select(QuestionVersion)
        .join(
            latest_number,
            latest_number.c.question_id == QuestionVersion.question_id,
        )
        .where(
            QuestionVersion.version_number == latest_number.c.max_version,
            QuestionVersion.review_status.in_(["submitted", "in_review"]),
        )
    ).all()

    submitted = sum(1 for row in rows if row.review_status == "submitted")
    in_review = sum(1 for row in rows if row.review_status == "in_review")

    return len(rows), submitted, in_review


def _attempts_by_exam(
    session: Session,
    rows: list[ExamAttempt],
) -> list[dict]:
    counts: dict[UUID | None, int] = {}

    for row in rows:
        counts[row.practice_exam_id] = counts.get(row.practice_exam_id, 0) + 1

    titles: dict[UUID, str] = {}
    exam_ids = [exam_id for exam_id in counts if exam_id is not None]
    if exam_ids:
        exams = session.exec(
            select(PracticeExam).where(PracticeExam.id.in_(exam_ids))
        ).all()
        titles = {exam.id: exam.name for exam in exams}

    table = [
        {
            "exam_id": str(exam_id),
            "title": titles.get(exam_id, "Unavailable"),
            "count": count,
        }
        for exam_id, count in counts.items()
        if exam_id is not None
    ]

    legacy = counts.get(None, 0)
    if legacy > 0:
        table.append(
            {
                "exam_id": None,
                "title": LEGACY_EXAM_ROW_TITLE,
                "count": legacy,
            }
        )

    table.sort(key=lambda item: item["count"], reverse=True)
    return table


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
    rows = _completed_attempt_rows(session, window, exam_id)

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
        completed_attempts=len(rows),
        participating_learners=len({row.user_id for row in rows}),
        pending_question_reviews=total_reviews,
        review_breakdown_submitted=breakdown_submitted,
        review_breakdown_in_review=breakdown_in_review,
        attempts_by_exam=_attempts_by_exam(session, rows),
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
    attempts = _completed_attempt_rows(session, window, exam_id)
    attempt_ids = [attempt.id for attempt in attempts]

    if not attempt_ids:
        return []

    grades = session.exec(
        select(ExamQuestionGrade).where(ExamQuestionGrade.attempt_id.in_(attempt_ids))
    ).all()

    buckets: dict[tuple[UUID, UUID], dict[str, int]] = {}
    for grade in grades:
        if grade.outcome not in RATE_ELIGIBLE_OUTCOMES:
            # Non-multiple-choice rows (short answers, missing keys) are
            # not correctness data — excluded from the MCQ rate table.
            continue
        key = (grade.question_id, grade.question_version_id)
        bucket = buckets.setdefault(key, {"correct": 0, "other": 0})
        if grade.outcome == "correct":
            bucket["correct"] += 1
        else:
            bucket["other"] += 1

    if not buckets:
        return []

    version_ids = {version_id for _, version_id in buckets}
    versions = {
        version.id: version
        for version in session.exec(
            select(QuestionVersion).where(QuestionVersion.id.in_(version_ids))
        ).all()
    }

    normalized_search = search.strip().lower() if search else None

    rates: list[QuestionAnswerRate] = []
    for (question_id, version_id), bucket in buckets.items():
        version = versions.get(version_id)
        if version is None:
            continue

        preview = version.question_text[:160]
        if normalized_search and normalized_search not in preview.lower():
            continue

        total = bucket["correct"] + bucket["other"]
        rate = round(bucket["correct"] * 100.0 / total, 2) if total > 0 else None

        rates.append(
            QuestionAnswerRate(
                question_id=question_id,
                question_version_id=version_id,
                version_number=version.version_number,
                question_preview=preview,
                responses=total,
                correct=bucket["correct"],
                incorrect_or_unanswered=bucket["other"],
                correct_rate=rate,
                limited_sample=0 < total < LIMITED_SAMPLE_THRESHOLD,
            )
        )

    rates.sort(key=lambda item: (item.correct_rate or 0.0, item.responses))
    return rates


def _attempt_pending_count(session: Session, attempt_id) -> int:
    """JHEP-116 AC2: the per-attempt finality rule from JHEP-122.

    Mirrors ``ExamAttemptService.results_payload``: a completed attempt is
    still Pending Grading while any submitted written response carries an
    ``ungraded`` grade. AI-provisional scores do not exist yet (JHEP-182/
    194), so they can never enter these aggregates.
    """
    rows = session.exec(
        select(ExamQuestionGrade, ExamResponse)
        .join(
            ExamResponse,
            (ExamResponse.attempt_id == ExamQuestionGrade.attempt_id)
            & (
                ExamResponse.question_version_id
                == ExamQuestionGrade.question_version_id
            ),
        )
        .where(ExamQuestionGrade.attempt_id == attempt_id)
    ).all()
    return sum(
        1
        for grade, response in rows
        if grade.outcome == "ungraded"
        and response.is_submitted
        and bool(response.text_response)
    )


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
    rows = _completed_attempt_rows(session, window, exam_id)

    graded = 0
    passed = 0
    failed = 0
    pending = 0
    scores: list[float] = []

    counts: dict[UUID | None, dict[str, list]] = {}

    for attempt in rows:
        result = session.exec(
            select(ExamResult).where(ExamResult.attempt_id == attempt.id)
        ).first()
        pending_count = _attempt_pending_count(session, attempt.id)

        if pending_count > 0 or result is None:
            # AC2: not a valid final result yet — Pending Grading only.
            pending += 1
            continue

        graded += 1
        scores.append(float(result.score_pct))
        if result.passed:
            passed += 1
        else:
            failed += 1

        bucket = counts.setdefault(attempt.practice_exam_id, [])
        bucket.append(result)

    titles: dict[UUID, str] = {}
    exam_ids = [exam_id for exam_id in counts if exam_id is not None]
    if exam_ids:
        exams = session.exec(
            select(PracticeExam).where(PracticeExam.id.in_(exam_ids))
        ).all()
        titles = {exam.id: exam.name for exam in exams}

    by_exam: list[ExamPerformanceEntry] = []
    for practice_exam_id, results in counts.items():
        title = (
            titles.get(practice_exam_id, "Unavailable")
            if practice_exam_id is not None
            else LEGACY_EXAM_ROW_TITLE
        )
        entry_pass = sum(1 for result in results if result.passed)
        entry_fail = len(results) - entry_pass
        entry_avg = (
            round(sum(float(r.score_pct) for r in results) / len(results), 1)
            if results
            else None
        )
        by_exam.append(
            ExamPerformanceEntry(
                exam_id=practice_exam_id,
                title=title,
                graded_attempts=len(results),
                pass_count=entry_pass,
                fail_count=entry_fail,
                pass_rate=(
                    round(entry_pass * 100.0 / len(results), 1) if results else None
                ),
                fail_rate=(
                    round(entry_fail * 100.0 / len(results), 1) if results else None
                ),
                average_score_pct=entry_avg,
                limited_sample=0 < len(results) < LIMITED_SAMPLE_THRESHOLD,
            )
        )

    normalized_search = search.strip().lower() if search else None
    if normalized_search:
        by_exam = [
            entry for entry in by_exam if normalized_search in entry.title.lower()
        ]

    by_exam.sort(key=lambda entry: entry.graded_attempts, reverse=True)

    average_score = round(sum(scores) / len(scores), 1) if scores else None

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
