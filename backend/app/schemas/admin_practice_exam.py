"""Administrator contracts for practice-exam configuration and publication."""

from typing import Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.exam_question_mix import configured_question_mix


class PracticeExamCreate(BaseModel):
    """Omitted mix fields retain the legacy API contract; zero excludes a type."""

    model_config = ConfigDict(extra="forbid")

    certification_id: UUID
    category_id: UUID
    name: str = Field(min_length=1, max_length=255)
    question_count: int | None = Field(default=None, strict=True, ge=1, le=100)
    short_answer_count: int | None = Field(default=None, strict=True, ge=0, le=100)
    essay_count: int | None = Field(default=None, strict=True, ge=0, le=100)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        name = value.strip()
        if not name:
            raise ValueError("Exam name must not be blank")
        return name

    @model_validator(mode="after")
    def validate_question_mix(self) -> Self:
        supplied = self.model_fields_set & {"short_answer_count", "essay_count"}
        if len(supplied) == 1:
            raise ValueError("Supply short_answer_count and essay_count together.")
        configured_question_mix(
            self.question_count, self.short_answer_count, self.essay_count
        )
        return self


class PracticeExamConfigurationUpdate(PracticeExamCreate):
    """A valid total is required; omitted mix fields preserve the stored mix."""

    question_count: int = Field(strict=True, ge=1, le=100)
    # Accept omission at parsing time so the locked service can return the
    # same recoverable 409 as a stale token (including for older clients).
    expected_configuration_token: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )


class PracticeExamPublicationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_published: bool
    expected_configuration_token: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )


class PracticeExamReadinessIssue(BaseModel):
    code: str
    message: str


class PracticeExamReadinessOut(BaseModel):
    ready: bool
    required_question_count: int | None
    eligible_question_count: int
    issues: list[PracticeExamReadinessIssue]


class AdminPracticeExamOut(BaseModel):
    id: UUID
    certification_id: UUID
    certification_name: str
    category_id: UUID
    category_name: str
    name: str
    question_count: int | None
    status: str
    readiness: PracticeExamReadinessOut
    configuration_token: str
    short_answer_count: int | None = None
    essay_count: int | None = None


class AdminPracticeExamListOut(BaseModel):
    items: list[AdminPracticeExamOut]
    count: int


class QuestionTypeAvailabilityOut(BaseModel):
    certification_id: UUID
    category_id: UUID
    multiple_choice: int
    short_answer: int
    essay: int
    certification_published: bool
    category_published: bool
