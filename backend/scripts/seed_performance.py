"""Generate isolated synthetic fixtures for JHEP-249 performance tests."""

from __future__ import annotations

import argparse
import json
import os
import secrets
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from sqlalchemy import text
from sqlmodel import Session

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import engine
from app.models import (
    AnswerOption,
    Category,
    Certification,
    PracticeExam,
    Question,
    QuestionVersion,
    User,
)

QUESTION_COUNT = 50
EXAM_SIZE = 10
MAX_LEARNERS = 1000


def require_performance_database() -> None:
    url = engine.url

    if (
        settings.environment != "local"
        or url.get_backend_name() != "postgresql"
        or url.host != "127.0.0.1"
        or url.port != 5549
        or url.database != "jhep249_perf"
        or url.username != "jhep249"
    ):
        raise RuntimeError("Refusing to seed outside the isolated JHEP-249 database.")


def seed(learner_count: int) -> dict:
    require_performance_database()

    if not 1 <= learner_count <= MAX_LEARNERS:
        raise ValueError("Learner count must be between 1 and 1000.")

    if settings.max_exam_questions < EXAM_SIZE:
        raise RuntimeError("MAX_EXAM_QUESTIONS is too low.")

    run_id = uuid4().hex[:12]

    author_id = uuid4()
    certification_id = uuid4()
    category_id = uuid4()

    learners = []
    exams = []

    with Session(engine) as session, session.begin():
        database, username = session.execute(
            text("SELECT current_database(), current_user")
        ).one()

        if (database, username) != ("jhep249_perf", "jhep249"):
            raise RuntimeError("Unexpected database identity.")

        session.add(
            User(
                id=author_id,
                email=f"jhep249-author-{run_id}@example.test",
                full_name="JHEP-249 Fixture Author",
                role="learner",
                is_verified=False,
            )
        )

        for number in range(1, learner_count + 1):
            user_id = uuid4()
            email = f"jhep249-{run_id}-{number:04d}@example.test"
            password = f"JhepPerf1!{secrets.token_urlsafe(18)}"

            session.add(
                User(
                    id=user_id,
                    email=email,
                    full_name=f"Performance Learner {number:04d}",
                    role="learner",
                    is_verified=True,
                    hashed_password=hash_password(password),
                )
            )

            learners.append(
                {
                    "id": str(user_id),
                    "email": email,
                    "password": password,
                }
            )

        session.flush()

        session.add(
            Certification(
                id=certification_id,
                name=f"JHEP-249 Performance {run_id}",
                code=f"PERF-{run_id.upper()}",
                passing_threshold_pct=70,
                feedback_mode="immediate",
                is_published=True,
            )
        )
        session.flush()

        session.add(
            Category(
                id=category_id,
                certification_id=certification_id,
                name="Performance Testing",
                is_published=True,
            )
        )
        session.flush()

        for number in range(1, QUESTION_COUNT + 1):
            question_id = uuid4()
            version_id = uuid4()

            session.add(
                Question(
                    id=question_id,
                    certification_id=certification_id,
                    category_id=category_id,
                    difficulty="easy",
                    created_by_id=author_id,
                )
            )
            session.flush()

            session.add(
                QuestionVersion(
                    id=version_id,
                    question_id=question_id,
                    version_number=1,
                    question_text=(
                        f"Performance question {number}: What is {number} + 1?"
                    ),
                    question_type="multiple_choice",
                    allows_multiple_answers=False,
                    explanation=f"The answer is {number + 1}.",
                    review_status="approved",
                    publication_status="active",
                    is_flagged=False,
                    submitted_by_id=author_id,
                    reviewed_by_id=author_id,
                    reviewed_at=datetime.now(UTC),
                )
            )
            session.flush()

            for position in range(1, 5):
                session.add(
                    AnswerOption(
                        id=uuid4(),
                        question_version_id=version_id,
                        position=position,
                        option_text=str(number + position),
                        is_correct=position == 1,
                    )
                )

        for number in range(1, 3):
            exam_id = uuid4()

            session.add(
                PracticeExam(
                    id=exam_id,
                    certification_id=certification_id,
                    category_id=category_id,
                    name=f"Performance Exam {number}",
                    question_count=EXAM_SIZE,
                    short_answer_count=0,
                    essay_count=0,
                    status="published",
                )
            )

            exams.append(
                {
                    "id": str(exam_id),
                    "name": f"Performance Exam {number}",
                }
            )

    return {
        "run_id": run_id,
        "database": "jhep249_perf",
        "learner_count": learner_count,
        "question_count": QUESTION_COUNT,
        "exam_size": EXAM_SIZE,
        "certification_id": str(certification_id),
        "category_id": str(category_id),
        "learners": learners,
        "exams": exams,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)

    parser.add_argument("--confirm-local", action="store_true")
    parser.add_argument("--learners", type=int, default=10)
    parser.add_argument("--output", type=Path, required=True)

    args = parser.parse_args()

    if not args.confirm_local:
        parser.error("--confirm-local is required.")

    if not 1 <= args.learners <= MAX_LEARNERS:
        parser.error("--learners must be between 1 and 1000.")

    require_performance_database()

    os.umask(0o077)
    args.output.parent.mkdir(parents=True, exist_ok=True)

    if args.output.exists():
        parser.error("Output already exists; choose a new filename.")

    with args.output.open("x", encoding="utf-8") as output:
        try:
            fixture = seed(args.learners)
            json.dump(fixture, output, indent=2)
            output.write("\n")
        except BaseException:
            args.output.unlink(missing_ok=True)
            raise

    print(
        f"Created {fixture['learner_count']} learners, "
        f"{fixture['question_count']} questions and "
        f"{len(fixture['exams'])} published exams."
    )
    print(f"Fixture run: {fixture['run_id']}")
    print(f"Credentials saved to: {args.output}")


if __name__ == "__main__":
    main()
