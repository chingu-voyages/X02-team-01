from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class AttemptByExamOut(BaseModel):
    """One Completed-Attempts-by-Exam table row (JHEP-115 AC6)."""

    exam_id: UUID | None
    title: str
    count: int


class DashboardOverviewOut(BaseModel):
    """The whole Administrator overview payload (JHEP-115)."""

    registered_learners: int

    completed_attempts: int
    participating_learners: int

    pending_question_reviews: int
    review_breakdown: dict[Literal["submitted", "in_review"], int]

    attempts_by_exam: list[AttemptByExamOut]

    filters: dict

    generated_at: datetime


class QuestionAnswerRateOut(BaseModel):
    """One multiple-choice question version's correct-answer rate (JHEP-117)."""

    question_id: UUID
    question_version_id: UUID
    version_number: int
    question_preview: str
    responses: int
    correct: int
    incorrect_or_unanswered: int
    correct_rate: float | None
    limited_sample: bool


class QuestionAnswerRateList(BaseModel):
    """The question-performance report table (JHEP-115 Reports section)."""

    items: list[QuestionAnswerRateOut]
    count: int


class ExamPerformanceRowOut(BaseModel):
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


class ExamPerformanceOut(BaseModel):
    """The exam-performance report: summary cards + by-exam table."""

    graded_attempts: int
    average_score_pct: float | None
    pass_count: int
    fail_count: int
    pass_rate: float | None
    fail_rate: float | None
    pending_grading: int
    by_exam: list[ExamPerformanceRowOut]
    filters: dict
    generated_at: datetime
