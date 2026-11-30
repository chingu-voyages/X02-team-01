"""Preview-only journal contracts; detailed answers use the shared review DTO."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.schemas.exam_review import ReviewStatus


class SavedQuestionStateOut(BaseModel):
    saved: bool
    entry_id: UUID | None = None
    saved_at: datetime | None = None

    @model_validator(mode="after")
    def consistent_state(self) -> "SavedQuestionStateOut":
        if self.saved:
            if self.entry_id is None or self.saved_at is None:
                raise ValueError("A saved state needs an entry ID and saved date")
        elif self.entry_id is not None or self.saved_at is not None:
            raise ValueError("An unsaved state cannot contain a saved entry")
        return self


class SavedQuestionOut(BaseModel):
    id: UUID
    attempt_id: UUID
    question_version_id: UUID
    position: Annotated[int, Field(ge=1)]
    question_count: Annotated[int, Field(ge=1)]
    preview: str
    question_type: Literal["multiple_choice", "short_answer", "essay"]
    source_exam_name: str
    certification_name: str
    submitted_at: datetime | None
    saved_at: datetime
    status: ReviewStatus


class SavedQuestionPageOut(BaseModel):
    items: list[SavedQuestionOut] = Field(default_factory=list)
    total: Annotated[int, Field(ge=0)]
    limit: Annotated[int, Field(ge=1, le=100)]
    offset: Annotated[int, Field(ge=0)]
