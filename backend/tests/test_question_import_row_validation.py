"""Regression coverage for row validation orchestration."""

from app.services.question_import_validation_service import (
    _validate_row_candidate,
)


def test_missing_fields_preserve_validation_order():
    issues = []

    result = _validate_row_candidate(
        {},
        row_number=7,
        issues=issues,
        certification_by_code={},
        categories_by_certification={},
        asset_lookup={},
    )

    assert result is None

    assert [(issue["field"], issue["code"]) for issue in issues] == [
        ("template_version", "UNSUPPORTED_TEMPLATE_VERSION"),
        ("certification_code", "REQUIRED_FIELD_MISSING"),
        ("difficulty", "REQUIRED_FIELD_MISSING"),
        ("question_type", "REQUIRED_FIELD_MISSING"),
        ("question_text", "REQUIRED_FIELD_MISSING"),
        ("explanation", "EXPLANATION_MISSING"),
    ]

    assert all(issue["row"] == 7 for issue in issues)


def test_invalid_row_preserves_answer_and_image_issues():
    issues = []

    result = _validate_row_candidate(
        {
            "template_version": "2.0",
            "certification_code": "UNKNOWN",
            "difficulty": "medium",
            "question_type": "short_answer",
            "question_text": "Explain IAM.",
            "explanation": "Example explanation.",
            "option_a": "Not allowed",
            "correct_answers": "A",
            "image_alt_text": "Image without filename",
        },
        row_number=8,
        issues=issues,
        certification_by_code={},
        categories_by_certification={},
        asset_lookup={},
    )

    assert result is None

    assert [issue["code"] for issue in issues] == [
        "CERTIFICATION_NOT_FOUND",
        "OPTIONS_NOT_ALLOWED",
        "CORRECT_ANSWERS_NOT_ALLOWED",
        "REQUIRED_FIELD_MISSING",
        "IMAGE_ALT_TEXT_WITHOUT_IMAGE",
    ]

    assert all(issue["row"] == 8 for issue in issues)
