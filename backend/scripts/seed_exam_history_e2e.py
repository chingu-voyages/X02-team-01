"""Isolated local JHEP-199 fixtures; never use on deployed databases."""

import argparse
import json
from uuid import UUID, uuid4

from sqlmodel import Session, select

from app.db.session import engine
from app.models import (
    Certification,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    PracticeExam,
    QuestionVersion,
    User,
)
from app.services.manual_grading_service import submit_final_grade
from scripts.seed_demo_exams import require_safe_local_database
from scripts.seed_question_review_e2e import MARKER as REVIEW_MARKER
from scripts.seed_question_review_e2e import seed_fixture

MARKER = "JHEP-199 E2E "


def seed_history_fixture(mode: str) -> dict:
    require_safe_local_database()
    fixture = seed_fixture(mode)
    # Stress long unbroken titles without creating data outside this fixture.
    name = f"{MARKER}{uuid4().hex[:12]} " + "History" * 22
    with Session(engine) as session, session.begin():
        exam = session.get(PracticeExam, UUID(str(fixture["practice_exam_id"])))
        if exam is None:
            raise RuntimeError("Expected a newly seeded history exam")
        exam.name = name
        session.add(exam)
    return {**fixture, "exam_name": name}


def grade_and_unpublish(attempt_id: UUID, version_id: UUID) -> dict:
    """Exercise the real grading service on a completed suite-owned fixture."""
    require_safe_local_database()
    with Session(engine) as session:
        attempt = session.get(ExamAttempt, attempt_id)
        if (
            attempt is None
            or attempt.status != "submitted"
            or attempt.practice_exam_id is None
        ):
            raise RuntimeError("Expected a submitted history fixture")
        learner = session.get(User, attempt.user_id)
        cert = session.get(Certification, attempt.certification_id)
        exam = session.get(PracticeExam, attempt.practice_exam_id)
        version = session.get(QuestionVersion, version_id)
        pinned = session.exec(
            select(ExamAttemptQuestion).where(
                ExamAttemptQuestion.attempt_id == attempt_id,
                ExamAttemptQuestion.question_version_id == version_id,
            )
        ).first()
        grade = session.exec(
            select(ExamQuestionGrade).where(
                ExamQuestionGrade.attempt_id == attempt_id,
                ExamQuestionGrade.question_version_id == version_id,
            )
        ).first()
        response = session.exec(
            select(ExamResponse).where(
                ExamResponse.attempt_id == attempt_id,
                ExamResponse.question_version_id == version_id,
            )
        ).first()
        if (
            learner is None
            or not learner.email.startswith("jhep105-e2e-")
            or not learner.email.endswith("@example.test")
            or cert is None
            or not cert.name.startswith(REVIEW_MARKER)
            or exam is None
            or exam.certification_id != cert.id
            or not exam.name.startswith(MARKER)
            or exam.name != attempt.exam_name_snapshot
            or exam.status != "published"
            or pinned is None
            or version is None
            or version.question_type != "short_answer"
            or not version.question_text.startswith("JHEP-72 fixture written:")
            or grade is None
            or grade.outcome != "ungraded"
            or response is None
            or not response.is_submitted
            or not response.text_response
        ):
            raise RuntimeError("Refusing to modify a non-history fixture")

        # A non-login actor is confined to this local fixture and cannot sign in.
        actor = User(
            email=f"jhep199-grader-{uuid4().hex}@example.test",
            full_name="JHEP-199 fixture grader",
            role="administrator",
            is_verified=False,
        )
        session.add(actor)
        session.flush()
        # The production service persists the final grade and result together.
        submit_final_grade(
            session,
            actor=actor,
            attempt_id=attempt_id,
            question_version_id=version_id,
            score=2,
            feedback="JHEP-199 recorded grade",
        )
        exam.name = "JHEP-199 fixture renamed after completion"
        exam.status = "unpublished"
        cert.name = "JHEP-199 fixture certification renamed after completion"
        cert.passing_threshold_pct = 100
        cert.is_published = False
        session.add_all([exam, cert])
        session.commit()
    return {"attempt_id": str(attempt_id)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-local", action="store_true")
    parser.add_argument("--mode", choices=("immediate", "deferred"))
    parser.add_argument("--grade-attempt", type=UUID)
    parser.add_argument("--written-version", type=UUID)
    args = parser.parse_args()
    if not args.confirm_local:
        parser.error("Confirm a disposable local database with --confirm-local")
    if args.mode and not args.grade_attempt and not args.written_version:
        result = seed_history_fixture(args.mode)
    elif args.grade_attempt and args.written_version and not args.mode:
        result = grade_and_unpublish(args.grade_attempt, args.written_version)
    else:
        parser.error("Supply --mode or both --grade-attempt and --written-version")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
