"""Focused regression tests for imported answer validation."""

from app.services.question_import_validation_service import (
    _answer_payload,
)


def test_multiple_choice_preserves_correct_options():
    issues = []

    result = _answer_payload(
        {
            "question_type": "multiple_choice",
            "option_a": "First",
            "option_b": "Second",
            "option_c": "Third",
            "correct_answers": "a; C",
        },
        row_number=2,
        issues=issues,
    )

    assert issues == []
    assert result == {
        "options": [
            {"option_text": "First", "is_correct": True},
            {"option_text": "Second", "is_correct": False},
            {"option_text": "Third", "is_correct": True},
        ],
        "expected_answer": None,
    }


def test_multiple_choice_preserves_validation_issue_order():
    issues = []

    _answer_payload(
        {
            "question_type": "multiple_choice",
            "option_a": "First",
            "option_c": "FIRST",
            "correct_answers": "B;B",
            "expected_answer": "Not allowed",
        },
        row_number=4,
        issues=issues,
    )

    assert [issue["code"] for issue in issues] == [
        "OPTION_GAP",
        "DUPLICATE_OPTION_TEXT",
        "DUPLICATE_ANSWER_REFERENCE",
        "INVALID_ANSWER_REFERENCE",
        "INVALID_ANSWER_REFERENCE",
        "EXPECTED_ANSWER_NOT_ALLOWED",
    ]

    assert all(issue["row"] == 4 for issue in issues)


def test_short_answer_preserves_expected_answer():
    issues = []

    result = _answer_payload(
        {
            "question_type": "short_answer",
            "expected_answer": "Identity and Access Management",
        },
        row_number=2,
        issues=issues,
    )

    assert issues == []
    assert result == {
        "options": [],
        "expected_answer": "Identity and Access Management",
    }


def test_short_answer_rejects_multiple_choice_fields():
    issues = []

    _answer_payload(
        {
            "question_type": "short_answer",
            "option_a": "Not allowed",
            "correct_answers": "A",
        },
        row_number=3,
        issues=issues,
    )

    assert [issue["code"] for issue in issues] == [
        "OPTIONS_NOT_ALLOWED",
        "CORRECT_ANSWERS_NOT_ALLOWED",
        "REQUIRED_FIELD_MISSING",
    ]


def test_unsupported_question_type_preserves_fallback():
    issues = []

    result = _answer_payload(
        {"question_type": "unsupported"},
        row_number=2,
        issues=issues,
    )

    assert result is None
    assert issues == []
