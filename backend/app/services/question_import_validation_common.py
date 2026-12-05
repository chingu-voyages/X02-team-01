"""Shared question import normalization and validation utilities."""

from __future__ import annotations

import json
import unicodedata
from hashlib import sha256
from uuid import UUID

TEXT_FIELDS = (
    "template_version",
    "certification_code",
    "category_name",
    "difficulty",
    "question_type",
    "question_text",
    "option_a",
    "option_b",
    "option_c",
    "option_d",
    "option_e",
    "option_f",
    "correct_answers",
    "expected_answer",
    "explanation",
    "image_filename",
    "image_alt_text",
)


def normalize_import_text(
    value: object,
) -> str | None:
    """Normalize one workbook textual value under contract-v2 rules."""

    if value is None:
        return None

    if isinstance(value, bool):
        text_value = "true" if value else "false"
    else:
        text_value = str(value)

    normalized = (
        unicodedata.normalize(
            "NFC",
            text_value,
        )
        .replace(
            "\r\n",
            "\n",
        )
        .replace(
            "\r",
            "\n",
        )
        .strip()
    )

    if not normalized:
        return None

    for character in normalized:
        codepoint = ord(character)

        if codepoint < 32 and character not in {
            "\n",
            "\t",
        }:
            raise ValueError("Text contains unsupported control characters")

    return normalized


def question_content_fingerprint(
    *,
    certification_id: UUID,
    category_id: UUID | None,
    question_type: str,
    question_text: str,
) -> str:
    """Create the exact deterministic duplicate key from contract v2."""

    material = {
        "certification_id": str(certification_id),
        "category_id": (str(category_id) if category_id is not None else None),
        "question_type": (question_type),
        "question_text": (normalize_import_text(question_text) or ""),
    }

    encoded = json.dumps(
        material,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")

    return sha256(encoded).hexdigest()


def _normalize_raw_payload(
    raw_payload: dict[
        str,
        object,
    ],
    *,
    row_number: int,
    issues: list[dict[str, object]],
) -> dict[
    str,
    object,
]:
    normalized: dict[
        str,
        object,
    ] = {}

    for field in TEXT_FIELDS:
        value = raw_payload.get(field)

        try:
            normalized[field] = normalize_import_text(value)

        except ValueError:
            normalized[field] = None

            issues.append(
                _issue(
                    row=row_number,
                    field=field,
                    severity=("error"),
                    code=("INVALID_CONTROL_CHARACTER"),
                    message=("Field contains an unsupported control character."),
                )
            )

    normalized["allows_multiple_answers"] = _normalize_boolean(
        raw_payload.get("allows_multiple_answers"),
        row_number=row_number,
        issues=issues,
    )

    return normalized


def _normalize_boolean(
    value: object,
    *,
    row_number: int,
    issues: list[dict[str, object]],
) -> bool | None:
    if isinstance(
        value,
        bool,
    ):
        return value

    normalized = normalize_import_text(value)

    if normalized is None:
        issues.append(
            _required_issue(
                row_number,
                "allows_multiple_answers",
            )
        )
        return None

    lowered = normalized.casefold()

    if lowered == "true":
        return True

    if lowered == "false":
        return False

    issues.append(
        _issue(
            row=row_number,
            field=("allows_multiple_answers"),
            severity="error",
            code=("INVALID_BOOLEAN"),
            message=("allows_multiple_answers must be true or false."),
        )
    )

    return None


def _required_issue(
    row_number: int,
    field: str,
) -> dict[
    str,
    object,
]:
    return _issue(
        row=row_number,
        field=field,
        severity="error",
        code="REQUIRED_FIELD_MISSING",
        message=(f"{field} is required."),
    )


def _issue(
    *,
    row: int | None,
    field: str | None,
    severity: str,
    code: str,
    message: str,
    cell: str | None = None,
    value_preview: str | None = None,
    related_rows: list[int] | None = None,
    asset_filename: str | None = None,
) -> dict[
    str,
    object,
]:
    return {
        "sheet": "Questions" if row is not None else None,
        "row": row,
        "field": field,
        "cell": cell,
        "severity": severity,
        "code": code,
        "message": message,
        "value_preview": (value_preview),
        "related_rows": (related_rows or []),
        "asset_filename": (asset_filename),
    }
