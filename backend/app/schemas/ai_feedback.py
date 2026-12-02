"""Read-only allowlisted contracts; never serialize an evaluation ORM row."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

FeedbackState = Literal[
    "deferred", "not_submitted", "pending", "processing", "ready", "unavailable"
]
LABEL = "AI-Assisted · Provisional"


class AiFeedbackOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    state: FeedbackState
    label: Literal["AI-Assisted · Provisional"] = LABEL
    provisional_score: int | None = Field(default=None, ge=0, strict=True)
    max_points: int | None = Field(default=None, gt=0, strict=True)
    strengths: str | None = Field(default=None, max_length=600)
    improvements: str | None = Field(default=None, max_length=600)

    @model_validator(mode="after")
    def check_state(self):
        fields = (
            self.provisional_score,
            self.max_points,
            self.strengths,
            self.improvements,
        )
        if self.state == "ready":
            if any(value is None for value in fields):
                raise ValueError("Ready feedback requires a complete result")
            if self.provisional_score > self.max_points:
                raise ValueError("Invalid provisional score")
        elif any(value is not None for value in fields):
            raise ValueError("Non-ready states cannot contain feedback")
        return self


class GuidanceAiFeedbackOut(BaseModel):
    """Learner and contributor projection: improvement guidance only."""

    model_config = ConfigDict(extra="forbid")

    state: FeedbackState
    label: Literal["AI-Assisted · Provisional"] = LABEL
    improvements: str | None = Field(default=None, max_length=600)

    @model_validator(mode="after")
    def check_state(self):
        if (self.state == "ready") != (self.improvements is not None):
            raise ValueError("Only ready feedback may contain improvements")
        return self


class AiCriterionOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    position: int = Field(gt=0, strict=True)
    awarded_points: int = Field(ge=0, strict=True)
    max_points: int = Field(gt=0, strict=True)


class ReviewerAiFeedbackOut(AiFeedbackOut):
    criteria: list[AiCriterionOut] | None = None

    @model_validator(mode="after")
    def check_breakdown(self):
        if self.criteria is None:
            return self
        if (
            self.state != "ready"
            or not self.criteria
            or len({c.position for c in self.criteria}) != len(self.criteria)
            or any(c.awarded_points > c.max_points for c in self.criteria)
            or sum(c.awarded_points for c in self.criteria) != self.provisional_score
            or sum(c.max_points for c in self.criteria) != self.max_points
        ):
            raise ValueError("Invalid criterion breakdown")
        return self
