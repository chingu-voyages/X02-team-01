"""Read-only local preflight and fixture snapshots for JHEP-200 browser tests.

This module never seeds, migrates, grades, deletes, or changes any record.
Existing isolated seed scripts supply the fixtures; all journal writes go
through the real authenticated HTTP API in Playwright.
"""

import argparse
import json
from uuid import UUID


def require_local_url(url) -> None:
    if url.get_backend_name() != "postgresql":
        raise RuntimeError("JHEP-200 browser tests require PostgreSQL")
    if url.host not in {"localhost", "127.0.0.1", "::1"}:
        raise RuntimeError("Refusing a remote or implicit database host")
    if not url.database or "prod" in url.database.lower():
        raise RuntimeError("Refusing a production-looking database name")


def require_fixture(attempt, learner, certification) -> None:
    """Restrict snapshots to the existing randomly named local E2E fixtures."""
    if (
        attempt is None
        or learner is None
        or certification is None
        or attempt.user_id != learner.id
        or attempt.certification_id != certification.id
        or not learner.email.startswith("jhep105-e2e-")
        or not learner.email.endswith("@example.test")
        or not certification.code.startswith("JHEP105-E2E-")
    ):
        raise RuntimeError("Refusing a snapshot of a non-fixture attempt")


def preflight() -> dict[str, bool]:
    from sqlalchemy import inspect

    from app.db.session import engine

    require_local_url(engine.url)
    inspector = inspect(engine)
    required = {
        "users",
        "certifications",
        "practice_exams",
        "exam_attempts",
        "exam_attempt_questions",
        "exam_responses",
        "exam_question_grades",
        "exam_results",
        "saved_questions",
    }
    if not required <= set(inspector.get_table_names()):
        raise RuntimeError(
            "Local schema is incomplete; apply the checkpoint-1 migration"
        )
    columns = {column["name"] for column in inspector.get_columns("exam_attempts")}
    if not {"exam_name_snapshot", "certification_name_snapshot"} <= columns:
        raise RuntimeError("The JHEP-199 historical-name migration is missing")
    return {"ready": True}


def snapshot(attempt_id: UUID) -> dict[str, list[dict]]:
    from sqlmodel import Session, select

    from app.db.session import engine
    from app.models import (
        Certification,
        ExamAttempt,
        ExamAttemptQuestion,
        ExamQuestionGrade,
        ExamResponse,
        ExamResult,
        User,
    )

    require_local_url(engine.url)
    with Session(engine) as session, session.no_autoflush:
        attempt = session.get(ExamAttempt, attempt_id)
        learner = session.get(User, attempt.user_id) if attempt is not None else None
        certification = (
            session.get(Certification, attempt.certification_id)
            if attempt is not None
            else None
        )
        require_fixture(attempt, learner, certification)
        result = {"ExamAttempt": [attempt.model_dump(mode="json")]}
        for model in (
            ExamAttemptQuestion,
            ExamResponse,
            ExamQuestionGrade,
            ExamResult,
        ):
            rows = session.exec(
                select(model).where(model.attempt_id == attempt_id)
            ).all()
            result[model.__name__] = sorted(
                [row.model_dump(mode="json") for row in rows],
                key=lambda row: row["id"],
            )
        return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-local", action="store_true")
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--preflight", action="store_true")
    operation.add_argument("--snapshot", type=UUID)
    args = parser.parse_args()
    if not args.confirm_local:
        parser.error("Confirm a disposable local database with --confirm-local")
    print(json.dumps(preflight() if args.preflight else snapshot(args.snapshot)))


if __name__ == "__main__":
    main()
