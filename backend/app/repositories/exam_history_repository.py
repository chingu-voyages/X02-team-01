"""Learner-owned completed attempts and persisted result summaries (JHEP-199)."""

from uuid import UUID

from sqlalchemy import and_, func
from sqlmodel import Session, select

from app.models import (
    Certification,
    ExamAttempt,
    ExamQuestionGrade,
    ExamResponse,
    ExamResult,
    PracticeExam,
    QuestionVersion,
)
from app.schemas.exam_history import ExamHistoryOut, HistoryResultStatus


def list_completed_exams(session: Session, learner_id: UUID) -> list[ExamHistoryOut]:
    # Match the existing results_payload definition of pending manual grading.
    # The correlated EXISTS never returns question or answer text to the caller.
    pending = (
        select(ExamQuestionGrade.id)
        .select_from(ExamQuestionGrade)
        .join(
            QuestionVersion, QuestionVersion.id == ExamQuestionGrade.question_version_id
        )
        .join(
            ExamResponse,
            and_(
                ExamResponse.attempt_id == ExamQuestionGrade.attempt_id,
                ExamResponse.question_version_id
                == ExamQuestionGrade.question_version_id,
            ),
        )
        .where(
            ExamQuestionGrade.attempt_id == ExamAttempt.id,
            ExamQuestionGrade.outcome == "ungraded",
            QuestionVersion.question_type != "multiple_choice",
            ExamResponse.is_submitted.is_(True),
            ExamResponse.text_response != "",
        )
        .correlate(ExamAttempt)
        .exists()
    )
    # No catalog visibility filters, grouping by exam, or per-attempt result reads.
    rows = session.exec(
        select(
            ExamAttempt.id,
            ExamAttempt.practice_exam_id,
            func.coalesce(
                ExamAttempt.certification_name_snapshot, Certification.name
            ).label("certification_name"),
            func.coalesce(ExamAttempt.exam_name_snapshot, PracticeExam.name).label(
                "exam_name"
            ),
            ExamAttempt.submitted_at,
            ExamResult.id.label("result_id"),
            ExamResult.points_possible,
            ExamResult.score_pct,
            ExamResult.passed,
            pending.label("pending_grading"),
        )
        .select_from(ExamAttempt)
        .join(Certification, Certification.id == ExamAttempt.certification_id)
        .outerjoin(PracticeExam, PracticeExam.id == ExamAttempt.practice_exam_id)
        .outerjoin(ExamResult, ExamResult.attempt_id == ExamAttempt.id)
        .where(
            ExamAttempt.user_id == learner_id,
            ExamAttempt.status == "submitted",
        )
        .order_by(ExamAttempt.submitted_at.desc().nulls_last(), ExamAttempt.id)
    ).all()

    attempts = []
    for row in rows:
        result_status: HistoryResultStatus
        score_percent = None
        passed = None
        if row.result_id is None:
            result_status = "unavailable"
        elif row.pending_grading:
            result_status = "pending_manual_grading"
        elif row.points_possible == 0:
            result_status = "not_assessed"
        elif row.passed is None:
            result_status = "unavailable"
        else:
            result_status = "finalized"
            score_percent = float(row.score_pct)
            passed = row.passed

        attempts.append(
            ExamHistoryOut(
                attempt_id=row.id,
                practice_exam_id=row.practice_exam_id,
                certification_name=row.certification_name,
                name=row.exam_name,
                submitted_at=row.submitted_at,
                result_status=result_status,
                score_percent=score_percent,
                passed=passed,
            )
        )
    return attempts
