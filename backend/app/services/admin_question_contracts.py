"""Shared contracts for administrative question management."""

from dataclasses import dataclass
from dataclasses import field as dataclass_field
from datetime import datetime
from uuid import UUID


class QuestionDraftScopeError(ValueError):
    """The selected certification/category scope is invalid."""


class QuestionBankNotFoundError(LookupError):
    """Question is absent or outside the current manager's permitted scope."""


class QuestionDraftNotEditableError(ValueError):
    """Current question version cannot be edited in place."""


class QuestionEditPreconditionRequiredError(ValueError):
    """A content edit must include the revision originally loaded by the editor."""


class QuestionPublishedRevisionForbiddenError(PermissionError):
    """Only an Administrator may revise published content."""


class QuestionReviewTransitionError(ValueError):
    """An invalid or out-of-order review-workflow transition (JHEP-119)."""


class QuestionBankNotAuthorizedError(Exception):
    """The actor cannot perform this action on this question."""


class QuestionDraftNotPublishableError(ValueError):
    """Latest version cannot be approved and published."""


class QuestionDraftNotRejectableError(ValueError):
    """Latest version cannot be rejected."""


class QuestionRubricTotalMismatchError(QuestionDraftScopeError):
    """JHEP-121 AC2: the rubric total does not match the criterion sum."""


@dataclass(frozen=True)
class CreatedQuestionDraft:
    question_id: UUID
    question_version_id: UUID
    version_number: int
    review_status: str
    publication_status: str


@dataclass(frozen=True)
class CreatedQuestionDraftReceipt(CreatedQuestionDraft):
    """The exact saved revision of a newly created question."""

    last_updated: datetime


@dataclass(frozen=True)
class QuestionBankOption:
    position: int
    option_text: str
    is_correct: bool


@dataclass(frozen=True)
class QuestionBankImage:
    """Safe media metadata for management screens."""

    id: UUID
    question_version_id: UUID
    position: int
    alt_text: str
    media_type: str
    url: str | None


@dataclass(frozen=True)
class QuestionBankCriterion:
    position: int
    name: str
    points: int


@dataclass(frozen=True)
class QuestionBankDetails:
    question_id: UUID
    question_version_id: UUID
    version_number: int
    certification_id: UUID
    certification_name: str
    category_id: UUID | None
    category_name: str | None
    difficulty: str
    question_text: str
    question_type: str
    allows_multiple_answers: bool
    explanation: str | None
    review_status: str
    publication_status: str
    review_note: str | None
    is_flagged: bool
    created_by_id: UUID
    submitted_by_id: UUID
    last_updated: datetime
    options: list[QuestionBankOption]
    expected_answer: str | None
    ai_assistance_enabled: bool = False
    max_points: int | None = None
    criteria_markdown: str | None = None
    rubric: list[QuestionBankCriterion] = dataclass_field(default_factory=list)
    images: list[QuestionBankImage] = dataclass_field(default_factory=list)
