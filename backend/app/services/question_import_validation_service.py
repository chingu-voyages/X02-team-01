"""Batch orchestration for staged JHEP-118 question imports."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlmodel import Session, select

from app.models.category import Category
from app.models.certification import Certification
from app.models.question import Question
from app.models.question_import_asset import QuestionImportAsset
from app.models.question_import_batch import QuestionImportBatch
from app.models.question_import_row import QuestionImportRow
from app.models.question_version import QuestionVersion
from app.services.question_import_answer_validation import (
    _answer_payload as _answer_payload,
)
from app.services.question_import_parser import normalize_import_image_filename
from app.services.question_import_row_validation import (
    _validate_row_candidate,
)
from app.services.question_import_validation_common import (
    _issue,
    _normalize_raw_payload,
)
from app.services.question_import_validation_common import (
    normalize_import_text as normalize_import_text,
)
from app.services.question_import_validation_common import (
    question_content_fingerprint as question_content_fingerprint,
)


@dataclass(frozen=True)
class QuestionImportValidationResult:
    """One complete validation receipt for a staged batch."""

    batch_id: UUID
    total_rows: int
    valid_rows: int
    error_rows: int
    warning_rows: int
    can_import: bool
    unused_asset_filenames: tuple[str, ...]


def validate_question_import_batch(
    session: Session,
    *,
    batch_id: UUID,
) -> QuestionImportValidationResult:
    """Validate all staged rows and update batch/row validation state."""

    batch = session.get(
        QuestionImportBatch,
        batch_id,
    )

    if batch is None:
        raise LookupError("Question import batch not found")

    rows = list(
        session.exec(
            select(QuestionImportRow)
            .where(QuestionImportRow.batch_id == batch.id)
            .order_by(QuestionImportRow.row_number)
        ).all()
    )

    assets = list(
        session.exec(
            select(QuestionImportAsset)
            .where(QuestionImportAsset.batch_id == batch.id)
            .order_by(QuestionImportAsset.source_filename)
        ).all()
    )

    certifications = list(session.exec(select(Certification)).all())

    categories = list(session.exec(select(Category)).all())

    certification_by_code = {
        certification.code.strip(): certification for certification in certifications
    }

    categories_by_certification: dict[
        UUID,
        list[Category],
    ] = {}

    for category in categories:
        categories_by_certification.setdefault(
            category.certification_id,
            [],
        ).append(category)

    asset_lookup = _asset_lookup(assets)

    existing_fingerprints = _existing_question_fingerprints(session)

    batch.status = "validating"
    batch.failure_message = None

    used_asset_ids = _validate_staged_rows(
        rows,
        certification_by_code=certification_by_code,
        categories_by_certification=categories_by_certification,
        asset_lookup=asset_lookup,
        existing_fingerprints=existing_fingerprints,
    )

    valid_rows, error_rows, warning_rows = _finalize_staged_rows(
        session,
        rows,
    )

    unused_asset_filenames = tuple(
        asset.source_filename
        for asset in assets
        if (asset.status == "valid" and asset.id not in used_asset_ids)
    )

    batch.total_rows = len(rows)
    batch.valid_rows = valid_rows
    batch.error_rows = error_rows
    batch.warning_rows = warning_rows + len(unused_asset_filenames)

    batch.status = "ready" if error_rows == 0 else "invalid"
    batch.validated_at = datetime.now(UTC)

    session.add(batch)
    session.commit()

    return QuestionImportValidationResult(
        batch_id=batch.id,
        total_rows=len(rows),
        valid_rows=valid_rows,
        error_rows=error_rows,
        warning_rows=(batch.warning_rows),
        can_import=(error_rows == 0),
        unused_asset_filenames=(unused_asset_filenames),
    )


def _validate_staged_rows(
    rows: list[QuestionImportRow],
    *,
    certification_by_code: dict[str, Certification],
    categories_by_certification: dict[UUID, list[Category]],
    asset_lookup: dict[str, QuestionImportAsset],
    existing_fingerprints: dict[str, UUID],
) -> set[UUID]:
    """Validate staged rows and track referenced assets."""
    candidate_fingerprints: dict[
        str,
        list[QuestionImportRow],
    ] = {}

    used_asset_ids: set[UUID] = set()

    for row in rows:
        row.status = "pending"
        row.normalized_payload = None
        row.validation_issues = []
        row.content_fingerprint = None
        row.duplicate_question_id = None
        row.matched_asset_id = None

        issues: list[dict[str, object]] = []

        normalized = _normalize_raw_payload(
            row.raw_payload,
            row_number=(row.row_number),
            issues=issues,
        )

        candidate = _validate_row_candidate(
            normalized,
            row_number=(row.row_number),
            issues=issues,
            certification_by_code=(certification_by_code),
            categories_by_certification=(categories_by_certification),
            asset_lookup=(asset_lookup),
        )

        if candidate is not None:
            row.normalized_payload = candidate["normalized_payload"]
            row.content_fingerprint = candidate["content_fingerprint"]

            matched_asset_id = candidate["matched_asset_id"]

            if matched_asset_id is not None:
                row.matched_asset_id = matched_asset_id
                used_asset_ids.add(matched_asset_id)

            candidate_fingerprints.setdefault(
                row.content_fingerprint,
                [],
            ).append(row)

            duplicate_question_id = existing_fingerprints.get(row.content_fingerprint)

            if duplicate_question_id is not None:
                row.duplicate_question_id = duplicate_question_id
                issues.append(
                    _issue(
                        row=(row.row_number),
                        field=("question_text"),
                        severity=("error"),
                        code=("DUPLICATE_IN_BANK"),
                        message=(
                            "A question with the same certification, "
                            "category, type, and normalized text already "
                            "exists in the question bank."
                        ),
                    )
                )

        row.validation_issues = issues

    _apply_in_file_duplicates(candidate_fingerprints)

    return used_asset_ids


def _finalize_staged_rows(
    session: Session,
    rows: list[QuestionImportRow],
) -> tuple[int, int, int]:
    """Assign final row statuses and return validation counts."""
    valid_rows = 0
    error_rows = 0
    warning_rows = 0

    for row in rows:
        issues = list(row.validation_issues)

        has_error = any(issue["severity"] == "error" for issue in issues)

        has_warning = any(issue["severity"] == "warning" for issue in issues)

        row.status = "invalid" if has_error else "valid"

        if has_error:
            error_rows += 1
        else:
            valid_rows += 1

        if has_warning:
            warning_rows += 1

        session.add(row)

    return valid_rows, error_rows, warning_rows


def _asset_lookup(
    assets: list[QuestionImportAsset],
) -> dict[
    str,
    QuestionImportAsset,
]:
    lookup: dict[
        str,
        QuestionImportAsset,
    ] = {}

    for asset in assets:
        normalized = normalize_import_image_filename(asset.source_filename)

        lookup[normalized] = asset

    return lookup


def _existing_question_fingerprints(
    session: Session,
) -> dict[
    str,
    UUID,
]:
    rows = session.exec(
        select(
            Question,
            QuestionVersion,
        ).join(
            QuestionVersion,
            QuestionVersion.question_id == Question.id,
        )
    ).all()

    fingerprints: dict[
        str,
        UUID,
    ] = {}

    for (
        question,
        version,
    ) in rows:
        fingerprint = question_content_fingerprint(
            certification_id=(question.certification_id),
            category_id=(question.category_id),
            question_type=(version.question_type),
            question_text=(version.question_text),
        )

        fingerprints.setdefault(
            fingerprint,
            question.id,
        )

    return fingerprints


def _apply_in_file_duplicates(
    candidate_fingerprints: dict[
        str,
        list[QuestionImportRow],
    ],
) -> None:
    for rows in candidate_fingerprints.values():
        if len(rows) < 2:
            continue

        related_rows = [row.row_number for row in rows]

        for row in rows:
            issues = list(row.validation_issues)

            issues.append(
                _issue(
                    row=(row.row_number),
                    field=("question_text"),
                    severity=("error"),
                    code=("DUPLICATE_IN_FILE"),
                    message=(
                        "Another row in this workbook has the same "
                        "certification, category, type, and normalized text."
                    ),
                    related_rows=(related_rows),
                )
            )

            row.validation_issues = issues
