"""Trusted input assembly and deterministic provisional-output validation."""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass
from typing import TYPE_CHECKING

from .screening import requires_manual_review

if TYPE_CHECKING:
    from app.models.exam_attempt_question import ExamAttemptQuestion
    from app.models.exam_response import ExamResponse
    from app.models.question_version import QuestionVersion
    from app.models.rubric_criterion import RubricCriterion
    from app.models.text_answer_key import TextAnswerKey

MAX_INPUT_BYTES = 6000
MAX_CRITERIA = 12
MAX_FEEDBACK_CHARS = 600

# A conservative screening layer, not a guarantee of anonymization. Never
# send known sensitive-looking data; preserve the original for manual review.
SENSITIVE = re.compile(
    r"[\w.+-]+@[\w.-]+\.[a-z]{2,}"
    r"|\b\d{3}-\d{2}-\d{4}\b"
    r"|\b(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b"
    r"|\b(?:sk|rk)-(?:[\w-]{12,})"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----"
    r"|\b(?:password|secret|api[_ -]?key)\s*[:=]\s*\S+",
    re.IGNORECASE,
)


class EvaluationUnavailableError(Exception):
    """Safe failure reason, never raw learner/provider data or credentials."""

    def __init__(self, reason: str):
        self.reason = reason
        super().__init__(reason)


@dataclass(frozen=True)
class Criterion:
    position: int
    name: str
    points: int


@dataclass(frozen=True)
class EvaluationInput:
    question: str
    answer: str
    model_answer: str
    criteria: tuple[Criterion, ...]

    def as_json(self) -> str:
        # Only positional criterion labels, never database IDs or account fields.
        return json.dumps(
            {
                "question": self.question,
                "answer": self.answer,
                "model_answer": self.model_answer,
                "rubric": [
                    {"position": c.position, "name": c.name, "max_points": c.points}
                    for c in self.criteria
                ],
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )


@dataclass(frozen=True)
class ProvisionalEvaluation:
    points: tuple[int, ...]
    strengths: str
    improvements: str
    model: str
    input_tokens: int
    output_tokens: int

    @property
    def provisional_score(self) -> int:
        return sum(self.points)


def _safe_input(text: object) -> bool:
    return (
        isinstance(text, str)
        and bool(text.strip())
        and len(text) <= MAX_INPUT_BYTES
        and not SENSITIVE.search(unicodedata.normalize("NFKC", text))
        and not any(
            unicodedata.category(c) in {"Cc", "Cf", "Cs"} and c not in "\n\r\t"
            for c in text
        )
    )


def prepare_input(
    response: ExamResponse,
    pinned: ExamAttemptQuestion,
    version: QuestionVersion,
    answer_key: TextAnswerKey,
    criteria: list[RubricCriterion],
) -> EvaluationInput:
    """Accept server-loaded records only, never caller-supplied API fields.

    The future orchestration layer must load the authorized attempt and records
    in one transaction. This function verifies their relationships again.
    """
    if (
        version.question_type != "short_answer"
        or version.ai_assistance_enabled is not True
        or version.review_status != "approved"
        or response.is_submitted is not True
        or response.selected_option_ids
        or response.attempt_id != pinned.attempt_id
        or response.question_id != pinned.question_id
        or version.question_id != pinned.question_id
        or response.question_version_id != pinned.question_version_id
        or version.id != pinned.question_version_id
        or answer_key.question_version_id != version.id
    ):
        raise EvaluationUnavailableError("ineligible_response")

    if (
        not 1 <= len(criteria) <= MAX_CRITERIA
        or type(answer_key.max_points) is not int
        or answer_key.max_points <= 0
        or any(
            c.question_version_id != version.id
            or type(c.position) is not int
            or c.position <= 0
            or type(c.points) is not int
            or c.points <= 0
            or not _safe_input(c.name)
            for c in criteria
        )
        or len({c.position for c in criteria}) != len(criteria)
        or sum(c.points for c in criteria) != answer_key.max_points
    ):
        raise EvaluationUnavailableError("invalid_rubric")

    if not all(
        _safe_input(text)
        for text in (
            version.question_text,
            response.text_response,
            answer_key.expected_answer,
        )
    ):
        raise EvaluationUnavailableError("unsafe_or_empty_input")

    if requires_manual_review(response.text_response):
        raise EvaluationUnavailableError("input_requires_manual_review")

    prepared = EvaluationInput(
        question=version.question_text,
        answer=response.text_response,
        model_answer=answer_key.expected_answer,
        criteria=tuple(
            Criterion(c.position, c.name, c.points)
            for c in sorted(criteria, key=lambda item: item.position)
        ),
    )
    if len(prepared.as_json().encode("utf-8")) > MAX_INPUT_BYTES:
        raise EvaluationUnavailableError("input_too_large")
    return prepared


def _unique_json(pairs: list[tuple[str, object]]) -> dict:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON key")
        result[key] = value
    return result


def parse_json(text: str) -> object:
    return json.loads(text, object_pairs_hook=_unique_json)


def _valid_feedback(value: object) -> bool:
    return (
        isinstance(value, str)
        and len(value) <= MAX_FEEDBACK_CHARS
        and not any(c in value for c in "<>`")
        and not SENSITIVE.search(unicodedata.normalize("NFKC", value))
        and not any(unicodedata.category(c) in {"Cc", "Cf", "Cs"} for c in value)
    )


def validate_feedback(
    data: object, prepared: EvaluationInput
) -> tuple[tuple[int, ...], str, str]:
    if not isinstance(data, dict) or set(data) != {
        "points",
        "strengths",
        "improvements",
        "needs_manual_review",
    }:
        raise EvaluationUnavailableError("invalid_provider_output")
    if type(data["needs_manual_review"]) is not bool:
        raise EvaluationUnavailableError("invalid_provider_output")
    points = data["points"]
    if (
        not isinstance(points, list)
        or len(points) != len(prepared.criteria)
        or any(
            type(point) is not int or not 0 <= point <= criterion.points
            for point, criterion in zip(points, prepared.criteria, strict=True)
        )
        or not _valid_feedback(data["strengths"])
        or not _valid_feedback(data["improvements"])
        or not (data["strengths"].strip() or data["improvements"].strip())
    ):
        raise EvaluationUnavailableError("invalid_provider_output")
    if data["needs_manual_review"]:
        raise EvaluationUnavailableError("model_abstained")
    return tuple(points), data["strengths"], data["improvements"]
