"""Answer-specific validation rules for imported questions."""

from __future__ import annotations

from app.services.question_import_validation_common import (
    _issue,
    _required_issue,
)

OPTION_FIELDS = (
    ("A", "option_a"),
    ("B", "option_b"),
    ("C", "option_c"),
    ("D", "option_d"),
    ("E", "option_e"),
    ("F", "option_f"),
)


def _answer_payload(
    normalized: dict[str, object],
    *,
    row_number: int,
    issues: list[dict[str, object]],
) -> dict[str, object] | None:
    """Dispatch answer validation by supported question type."""
    question_type = normalized.get("question_type")

    if question_type == "multiple_choice":
        return _multiple_choice_payload(
            normalized,
            row_number=row_number,
            issues=issues,
        )

    if question_type == "short_answer":
        return _short_answer_payload(
            normalized,
            row_number=row_number,
            issues=issues,
        )

    return None


def _multiple_choice_payload(
    normalized: dict[str, object],
    *,
    row_number: int,
    issues: list[dict[str, object]],
) -> dict[str, object]:
    """Validate multiple-choice options and answer references."""
    option_values = [
        (
            letter,
            field,
            normalized.get(field),
        )
        for (
            letter,
            field,
        ) in OPTION_FIELDS
    ]

    gap_seen = False
    provided_options: list[
        tuple[
            str,
            str,
        ]
    ] = []

    for (
        letter,
        field,
        value,
    ) in option_values:
        if not value:
            gap_seen = True
            continue

        if gap_seen:
            issues.append(
                _issue(
                    row=(row_number),
                    field=field,
                    severity=("error"),
                    code=("OPTION_GAP"),
                    message=(
                        "Multiple-choice options must be contiguous from option A."
                    ),
                )
            )

        provided_options.append(
            (
                letter,
                str(value),
            )
        )

    normalized_option_values = [value.casefold() for _, value in provided_options]

    if len(normalized_option_values) != len(set(normalized_option_values)):
        issues.append(
            _issue(
                row=row_number,
                field=None,
                severity="error",
                code=("DUPLICATE_OPTION_TEXT"),
                message=("Multiple-choice options must not contain duplicate text."),
            )
        )

    correct_answers = _correct_answer_letters(
        normalized.get("correct_answers"),
        row_number=(row_number),
        issues=issues,
    )

    supplied_letters = {letter for letter, _ in provided_options}

    for letter in correct_answers:
        if letter not in supplied_letters:
            issues.append(
                _issue(
                    row=(row_number),
                    field=("correct_answers"),
                    severity=("error"),
                    code=("INVALID_ANSWER_REFERENCE"),
                    message=(
                        f"Correct answer {letter} does not reference a supplied option."
                    ),
                )
            )

    if normalized.get("expected_answer") is not None:
        issues.append(
            _issue(
                row=row_number,
                field=("expected_answer"),
                severity="error",
                code=("EXPECTED_ANSWER_NOT_ALLOWED"),
                message=("Multiple-choice questions must leave expected_answer blank."),
            )
        )

    return {
        "options": [
            {
                "option_text": (value),
                "is_correct": (letter in correct_answers),
            }
            for (
                letter,
                value,
            ) in provided_options
        ],
        "expected_answer": None,
    }


def _short_answer_payload(
    normalized: dict[str, object],
    *,
    row_number: int,
    issues: list[dict[str, object]],
) -> dict[str, object]:
    """Validate short-answer fields and build the answer payload."""
    for (
        _letter,
        field,
    ) in OPTION_FIELDS:
        if normalized.get(field):
            issues.append(
                _issue(
                    row=(row_number),
                    field=field,
                    severity=("error"),
                    code=("OPTIONS_NOT_ALLOWED"),
                    message=("Short-answer questions must leave option columns blank."),
                )
            )

    if normalized.get("correct_answers"):
        issues.append(
            _issue(
                row=row_number,
                field=("correct_answers"),
                severity="error",
                code=("CORRECT_ANSWERS_NOT_ALLOWED"),
                message=("Short-answer questions must leave correct_answers blank."),
            )
        )

    expected_answer = normalized.get("expected_answer")

    if not expected_answer:
        issues.append(
            _required_issue(
                row_number,
                "expected_answer",
            )
        )

    return {
        "options": [],
        "expected_answer": (expected_answer),
    }


def _correct_answer_letters(
    value: object,
    *,
    row_number: int,
    issues: list[dict[str, object]],
) -> list[str]:
    if value is None:
        return []

    raw_letters = [
        item.strip().upper() for item in str(value).split(";") if item.strip()
    ]

    if len(raw_letters) != len(set(raw_letters)):
        issues.append(
            _issue(
                row=row_number,
                field=("correct_answers"),
                severity="error",
                code=("DUPLICATE_ANSWER_REFERENCE"),
                message=(
                    "correct_answers contains the same answer letter more than once."
                ),
            )
        )

    valid_letters = {letter for letter, _ in OPTION_FIELDS}

    for letter in raw_letters:
        if letter not in valid_letters:
            issues.append(
                _issue(
                    row=row_number,
                    field=("correct_answers"),
                    severity="error",
                    code=("INVALID_ANSWER_REFERENCE"),
                    message=(f"Unsupported correct answer reference: {letter}."),
                )
            )

    return raw_letters
