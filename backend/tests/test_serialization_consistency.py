"""JHEP-247: internal grading type and serialization consistency."""

from decimal import Decimal
from uuid import uuid4

from app.models.exam_result import ExamResult


def test_exam_result_preserves_decimal_percentage() -> None:
    result = ExamResult(
        attempt_id=uuid4(),
        points_earned=2,
        points_possible=3,
        score_pct=Decimal("66.6667"),
        threshold_pct=70,
        passed=False,
    )

    payload = result.model_dump(warnings="error")

    assert isinstance(result.score_pct, Decimal)
    assert isinstance(payload["score_pct"], Decimal)
    assert payload["score_pct"] == Decimal("66.6667")


def test_exam_result_preserves_zero_percentage() -> None:
    result = ExamResult(
        attempt_id=uuid4(),
        points_earned=0,
        points_possible=0,
        score_pct=Decimal("0.0000"),
        threshold_pct=70,
        passed=None,
    )

    payload = result.model_dump(warnings="error")

    assert payload["score_pct"] == Decimal("0.0000")
    assert result.passed is None
