"""JHEP-225 local-only browser fixture: two questions of each supported type.

Reuses the existing isolated publication fixture and real administrator MFA.
Creates fresh records only; never clears or changes an existing question bank.
"""

import argparse
import json
from datetime import UTC, datetime
from uuid import UUID

from sqlmodel import Session, select

from app.db.session import engine
from app.models import Question, QuestionVersion, User
from scripts.seed_demo_exams import require_safe_local_database
from scripts.seed_exam_publication_e2e import seed_publication_fixture


def seed_question_mix_fixture() -> dict[str, object]:
    require_safe_local_database()
    fixture = seed_publication_fixture()
    admin_email = fixture["administrator"]["email"]
    with Session(engine) as session, session.begin():
        admin = session.exec(select(User).where(User.email == admin_email)).one()
        for kind in ("short_answer", "essay"):
            for number in range(1, 3):
                question = Question(
                    certification_id=UUID(str(fixture["certification_id"])),
                    category_id=UUID(str(fixture["category_id"])),
                    difficulty="easy",
                    created_by_id=admin.id,
                )
                session.add(question)
                session.flush()
                session.add(
                    QuestionVersion(
                        question_id=question.id,
                        version_number=1,
                        question_text=f"JHEP-225 {kind} question {number}: explain your answer.",
                        question_type=kind,
                        allows_multiple_answers=False,
                        review_status="approved",
                        publication_status="active",
                        is_flagged=False,
                        submitted_by_id=admin.id,
                        reviewed_by_id=admin.id,
                        reviewed_at=datetime.now(UTC),
                    )
                )
    fixture["exam_name"] = str(fixture["exam_name"]).replace("JHEP-201", "JHEP-225")
    return fixture


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-local", action="store_true")
    args = parser.parse_args()
    if not args.confirm_local:
        parser.error("Confirm an isolated local database with --confirm-local")
    print(json.dumps(seed_question_mix_fixture()))


if __name__ == "__main__":
    main()
