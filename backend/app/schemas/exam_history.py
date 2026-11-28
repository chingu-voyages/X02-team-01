"""Read-only learner attempt history; no answers, keys or provisional scores."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

HistoryResultStatus = Literal[
    "finalized", "pending_manual_grading", "not_assessed", "unavailable"
]


class ExamHistoryOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attempt_id: UUID
    practice_exam_id: UUID | None
    certification_name: str
    name: str | None
    submitted_at: datetime | None
    result_status: HistoryResultStatus
    score_percent: float | None
    passed: bool | None


class ExamHistoryListOut(BaseModel):
    attempts: list[ExamHistoryOut] = Field(default_factory=list)
