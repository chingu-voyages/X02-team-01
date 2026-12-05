"""Catalog and field validation for individual imported rows."""

from __future__ import annotations

from uuid import UUID

from pydantic import ValidationError

from app.models.category import Category
from app.models.certification import Certification
from app.models.question_import_asset import QuestionImportAsset
from app.schemas.admin_question import QuestionDraftCreate
from app.services.question_image_validation import MAX_ALT_TEXT_LENGTH
from app.services.question_import_answer_validation import _answer_payload
from app.services.question_import_parser import (
    IMPORT_TEMPLATE_VERSION,
    QuestionImportParseError,
    normalize_import_image_filename,
)
from app.services.question_import_validation_common import (
    _issue,
    _required_issue,
    question_content_fingerprint,
)

INLINE_MATH_OPEN = r"\("


INLINE_MATH_CLOSE = r"\)"


DISPLAY_MATH_OPEN = r"\["


DISPLAY_MATH_CLOSE = r"\]"


def _validate_row_candidate(
    normalized: dict[
        str,
        object,
    ],
    *,
    row_number: int,
    issues: list[dict[str, object]],
    certification_by_code: dict[
        str,
        Certification,
    ],
    categories_by_certification: dict[
        UUID,
        list[Category],
    ],
    asset_lookup: dict[
        str,
        QuestionImportAsset,
    ],
) -> (
    dict[
        str,
        object,
    ]
    | None
):
    template_version = normalized.get("template_version")

    if template_version != IMPORT_TEMPLATE_VERSION:
        issues.append(
            _issue(
                row=row_number,
                field=("template_version"),
                severity="error",
                code=("UNSUPPORTED_TEMPLATE_VERSION"),
                message=(
                    f"template_version must be exactly {IMPORT_TEMPLATE_VERSION}."
                ),
            )
        )

    certification, category = _resolve_row_catalog(
        normalized,
        row_number=row_number,
        issues=issues,
        certification_by_code=certification_by_code,
        categories_by_certification=categories_by_certification,
    )

    difficulty, question_type, question_text, explanation = _validate_question_fields(
        normalized,
        row_number=row_number,
        issues=issues,
    )

    answer_payload = _answer_payload(
        normalized,
        row_number=row_number,
        issues=issues,
    )

    matched_asset_id = _validate_image_reference(
        normalized,
        row_number=row_number,
        issues=issues,
        asset_lookup=(asset_lookup),
    )

    if (
        certification is None
        or difficulty is None
        or question_type is None
        or question_text is None
        or answer_payload is None
    ):
        return None

    draft_payload = {
        "certification_id": (certification.id),
        "category_id": (category.id if category is not None else None),
        "difficulty": difficulty,
        "question_text": (question_text),
        "question_type": (question_type),
        "allows_multiple_answers": (normalized.get("allows_multiple_answers")),
        "explanation": (explanation),
        "options": (answer_payload["options"]),
        "expected_answer": (answer_payload["expected_answer"]),
    }

    try:
        validated = QuestionDraftCreate.model_validate(draft_payload)

    except ValidationError as exc:
        for error in exc.errors():
            location = error.get("loc") or ()

            field = str(location[0]) if location else None

            issues.append(
                _issue(
                    row=(row_number),
                    field=field,
                    severity=("error"),
                    code=("QUESTION_VALIDATION_ERROR"),
                    message=str(
                        error.get(
                            "msg",
                            "Question data is invalid.",
                        )
                    ),
                )
            )

        return None

    if validated.question_type == "short_answer":
        issues.append(
            _issue(
                row=row_number,
                field=("expected_answer"),
                severity=("warning"),
                code=("SHORT_ANSWER_NOT_AUTO_GRADED"),
                message=(
                    "Short-answer grading follows the application's existing "
                    "manual/non-MCQ grading behavior."
                ),
            )
        )

    normalized_payload = validated.model_dump(mode="json")

    normalized_payload["image_filename"] = normalized.get("image_filename")

    normalized_payload["image_alt_text"] = normalized.get("image_alt_text")

    fingerprint = question_content_fingerprint(
        certification_id=(certification.id),
        category_id=(category.id if category is not None else None),
        question_type=(validated.question_type),
        question_text=(validated.question_text),
    )

    return {
        "normalized_payload": (normalized_payload),
        "content_fingerprint": (fingerprint),
        "matched_asset_id": (matched_asset_id),
    }


def _resolve_row_catalog(
    normalized: dict[str, object],
    *,
    row_number: int,
    issues: list[dict[str, object]],
    certification_by_code: dict[str, Certification],
    categories_by_certification: dict[UUID, list[Category]],
) -> tuple[Certification | None, Category | None]:
    """Resolve catalog references and report validation issues."""
    certification_code = normalized.get("certification_code")

    certification = None

    if not certification_code:
        issues.append(
            _required_issue(
                row_number,
                "certification_code",
            )
        )
    else:
        certification = certification_by_code.get(str(certification_code))

        if certification is None:
            issues.append(
                _issue(
                    row=row_number,
                    field=("certification_code"),
                    severity="error",
                    code=("CERTIFICATION_NOT_FOUND"),
                    message=(
                        "Certification code does not match an existing certification."
                    ),
                    value_preview=str(certification_code),
                )
            )

    category = None
    category_name = normalized.get("category_name")

    if certification is not None:
        if not category_name:
            issues.append(
                _issue(
                    row=row_number,
                    field=("category_name"),
                    severity=("warning"),
                    code=("CATEGORY_MISSING"),
                    message=(
                        "Question has no category. It can be imported, "
                        "but category-based learner workflows may not include it."
                    ),
                )
            )
        else:
            matches = [
                item
                for item in (
                    categories_by_certification.get(
                        certification.id,
                        [],
                    )
                )
                if (item.name.strip().casefold() == str(category_name).casefold())
            ]

            if not matches:
                issues.append(
                    _issue(
                        row=row_number,
                        field=("category_name"),
                        severity=("error"),
                        code=("CATEGORY_NOT_FOUND"),
                        message=(
                            "Category does not exist under the selected certification."
                        ),
                        value_preview=str(category_name),
                    )
                )

            elif len(matches) > 1:
                issues.append(
                    _issue(
                        row=row_number,
                        field="category_name",
                        severity="error",
                        code="AMBIGUOUS_CATALOG_REFERENCE",
                        message="Category name matches more than one category.",
                        value_preview=str(category_name),
                    ),
                )

            else:
                category = matches[0]

    if certification is not None and (
        not certification.is_published
        or (category is not None and not category.is_published)
    ):
        issues.append(
            _issue(
                row=row_number,
                field=None,
                severity="warning",
                code=("CATALOG_UNPUBLISHED"),
                message=(
                    "Question references unpublished certification/category content."
                ),
            )
        )

    return certification, category


def _validate_question_fields(
    normalized: dict[str, object],
    *,
    row_number: int,
    issues: list[dict[str, object]],
) -> tuple[object, object, object, object]:
    """Validate required question fields, math and explanation."""
    difficulty = normalized.get("difficulty")

    if not difficulty:
        issues.append(
            _required_issue(
                row_number,
                "difficulty",
            )
        )

    question_type = normalized.get("question_type")

    if not question_type:
        issues.append(
            _required_issue(
                row_number,
                "question_type",
            )
        )

    question_text = normalized.get("question_text")

    if not question_text:
        issues.append(
            _required_issue(
                row_number,
                "question_text",
            )
        )
    else:
        _validate_math(
            str(question_text),
            row_number=(row_number),
            issues=issues,
        )

    explanation = normalized.get("explanation")

    if not explanation:
        issues.append(
            _issue(
                row=row_number,
                field="explanation",
                severity="warning",
                code=("EXPLANATION_MISSING"),
                message=("Question has no learner explanation."),
            )
        )

    return difficulty, question_type, question_text, explanation


def _validate_image_reference(
    normalized: dict[
        str,
        object,
    ],
    *,
    row_number: int,
    issues: list[dict[str, object]],
    asset_lookup: dict[
        str,
        QuestionImportAsset,
    ],
) -> UUID | None:
    image_filename = normalized.get("image_filename")

    image_alt_text = normalized.get("image_alt_text")

    if not image_filename and not image_alt_text:
        return None

    if image_filename and not image_alt_text:
        issues.append(
            _issue(
                row=row_number,
                field=("image_alt_text"),
                severity="error",
                code=("IMAGE_ALT_TEXT_REQUIRED"),
                message=("image_alt_text is required when image_filename is supplied."),
            )
        )

    if image_alt_text and not image_filename:
        issues.append(
            _issue(
                row=row_number,
                field=("image_alt_text"),
                severity="error",
                code=("IMAGE_ALT_TEXT_WITHOUT_IMAGE"),
                message=("image_alt_text must be blank when image_filename is blank."),
            )
        )

        return None

    if image_alt_text and len(str(image_alt_text)) > MAX_ALT_TEXT_LENGTH:
        issues.append(
            _issue(
                row=row_number,
                field=("image_alt_text"),
                severity="error",
                code=("IMAGE_ALT_TEXT_TOO_LONG"),
                message=(
                    f"Image alt text must not exceed {MAX_ALT_TEXT_LENGTH} characters."
                ),
            )
        )

    if not image_filename:
        return None

    try:
        normalized_filename = normalize_import_image_filename(str(image_filename))
    except QuestionImportParseError as exc:
        issues.append(
            _issue(
                row=row_number,
                field=("image_filename"),
                severity="error",
                code=exc.code,
                message=exc.message,
            )
        )
        return None

    asset = asset_lookup.get(normalized_filename)

    if asset is None:
        issues.append(
            _issue(
                row=row_number,
                field=("image_filename"),
                severity="error",
                code=("MISSING_IMAGE_FILE"),
                message=(
                    "Referenced image file has not been supplied to this import batch."
                ),
                asset_filename=(str(image_filename)),
            )
        )
        return None

    if asset.status != "valid":
        issues.append(
            _issue(
                row=row_number,
                field=("image_filename"),
                severity="error",
                code=("INVALID_IMAGE_FILE"),
                message=("Referenced image file has not passed image validation."),
                asset_filename=(asset.source_filename),
            )
        )
        return None

    return asset.id


def _validate_math(
    question_text: str,
    *,
    row_number: int,
    issues: list[dict[str, object]],
) -> None:
    inline_open = question_text.count(INLINE_MATH_OPEN)
    inline_close = question_text.count(INLINE_MATH_CLOSE)
    display_open = question_text.count(DISPLAY_MATH_OPEN)
    display_close = question_text.count(DISPLAY_MATH_CLOSE)

    if inline_open != inline_close or display_open != display_close:
        issues.append(
            _issue(
                row=row_number,
                field=("question_text"),
                severity="error",
                code=("MATH_DELIMITER_MISMATCH"),
                message=(
                    "Math delimiters must use balanced \\( \\) and \\[ \\] pairs."
                ),
            )
        )
        return

    if inline_open or display_open:
        issues.append(
            _issue(
                row=row_number,
                field=("question_text"),
                severity=("warning"),
                code=("MATH_PREVIEW_RECOMMENDED"),
                message=(
                    "Review this math-bearing question in the visual import preview."
                ),
            )
        )
