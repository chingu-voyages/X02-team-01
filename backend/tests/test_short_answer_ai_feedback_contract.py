"""Pure disclosure contract tests; do not require PostgreSQL or a provider."""

import pytest
from pydantic import ValidationError

from app.schemas.ai_feedback import (
    AiFeedbackOut,
    GuidanceAiFeedbackOut,
    ReviewerAiFeedbackOut,
)


@pytest.mark.parametrize(
    "state", ["deferred", "not_submitted", "pending", "processing", "unavailable"]
)
def test_non_ready_state_only_serializes_state_and_label(state):
    assert AiFeedbackOut(state=state).model_dump(exclude_none=True) == {
        "state": state,
        "label": "AI-Assisted · Provisional",
    }
    with pytest.raises(ValidationError):
        AiFeedbackOut(state=state, provisional_score=0)


def valid_result():
    return {
        "state": "ready",
        "provisional_score": 1,
        "max_points": 2,
        "strengths": "Identifies protection.",
        "improvements": "Mention integrity.",
    }


@pytest.mark.parametrize(
    "extra",
    [
        {"expected_answer": "secret"},
        {"rubric_snapshot": []},
        {"claim_token": "private"},
        {"input_digest": "private"},
        {"input_tokens": 123},
        {"criteria": []},
        {"final_grade": 2},
        {"label": "Final grade"},
        {"provisional_score": 3},
        {"provisional_score": True},
        {"max_points": "2"},
        {"strengths": None},
    ],
)
def test_internal_contract_rejects_unsafe_or_unexpected_fields(extra):
    with pytest.raises(ValidationError):
        AiFeedbackOut(**(valid_result() | extra))


def test_valid_reviewer_breakdown_and_learner_projection():
    review = ReviewerAiFeedbackOut(
        **valid_result(),
        criteria=[{"position": 1, "awarded_points": 1, "max_points": 2}],
    )
    learner = GuidanceAiFeedbackOut(
        state=review.state, improvements=review.improvements
    )
    assert learner.model_dump(exclude_none=True) == {
        "state": "ready",
        "label": "AI-Assisted · Provisional",
        "improvements": "Mention integrity.",
    }
    assert review.criteria[0].awarded_points == review.provisional_score == 1


@pytest.mark.parametrize(
    "criteria",
    [
        [],
        [{"position": 1, "awarded_points": 2, "max_points": 2}],
        [{"position": 1, "awarded_points": 1, "max_points": 3}],
        [{"position": 1, "awarded_points": 3, "max_points": 2}],
        [
            {"position": 1, "awarded_points": 1, "max_points": 1},
            {"position": 1, "awarded_points": 0, "max_points": 1},
        ],
    ],
)
def test_reviewer_breakdown_rejects_inconsistent_points(criteria):
    with pytest.raises(ValidationError):
        ReviewerAiFeedbackOut(**valid_result(), criteria=criteria)


@pytest.mark.parametrize(
    "extra",
    [
        {"provisional_score": 1},
        {"max_points": 2},
        {"strengths": "Good start"},
        {"criteria": []},
        {"expected_answer": "private"},
    ],
)
def test_guidance_contract_rejects_private_fields(extra):
    with pytest.raises(ValidationError):
        GuidanceAiFeedbackOut(state="ready", improvements="Add detail", **extra)


def test_guidance_contract_state_and_empty_improvement():
    assert GuidanceAiFeedbackOut(state="ready", improvements="").improvements == ""
    with pytest.raises(ValidationError):
        GuidanceAiFeedbackOut(state="ready")
    with pytest.raises(ValidationError):
        GuidanceAiFeedbackOut(state="pending", improvements="Private")
