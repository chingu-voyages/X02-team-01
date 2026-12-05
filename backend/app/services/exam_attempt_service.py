"""Learner attempt lifecycle: save answers, submit questions/exams, results.

Implements the backend halves of JHEP-32 (save responses, navigate, resume)
and JHEP-34 (final submission) and the HTTP-facing grading flow for
JHEP-35. Scoring itself stays exclusively in `grading_service.py`.

Feedback modes (snapshotted onto the attempt at creation; fixed for the
attempt's lifetime — admin edits never change running attempts):
- ``immediate``: each question submit releases that question's own verdict,
  correct option ids and the post-submission explanation right away.
- ``deferred`` (default): nothing is released until after final submission.

Correctness data is never released for an in-progress attempt in deferred
mode, and the trusted answer key is disclosed only after final submission
in either mode.
"""

from collections import defaultdict
from datetime import UTC, datetime
from uuid import UUID

from sqlmodel import Session, select

from app.models import (
    AnswerOption,
    ExamAttempt,
    ExamAttemptQuestion,
    ExamQuestionGrade,
    ExamResponse,
    ExamResult,
    QuestionVersion,
    TextAnswerKey,
)
from app.schemas.exam import MAX_TEXT_ANSWER_LENGTH
from app.services.exam_review_service import completed_review_payload
from app.services.grading_service import (
    AttemptNotSubmittedError,
    GradedQuestion,
    GradingService,
    PinnedQuestion,
    compute_grades,
)

MC_TYPE = "multiple_choice"
ESSAY_TYPE = "essay"


class AttemptQuestionNotFoundError(LookupError):
    """The pinned question does not belong to this attempt."""


class QuestionAlreadyLockedError(ValueError):
    """The question was already individually submitted and cannot change."""


class AttemptAlreadySubmittedError(ValueError):
    """The exam was finally submitted; no edits or duplicate submits."""


class RecoveryRevisionConflictError(ValueError):
    """A write was based on an older answer/position snapshot."""


class AttemptNotGradableError(ValueError):
    """The attempt has no recorded threshold snapshot (historical rows)."""


class NoAnswerContentError(ValueError):
    """A question submit arrived with neither selections nor text."""


class InvalidResponseContentError(ValueError):
    """Selections/text do not fit the pinned question's configuration."""


def _utcnow() -> datetime:
    return datetime.now(UTC)


class SavedAttemptResponses:
    """Concrete JHEP-32 response source handed to `GradingService`.

    Reads only `is_submitted` rows for the attempt and maps them to
    selections keyed by pinned question version id — exactly the shape the
    grading engine's contract requires.
    """

    def __init__(self, session: Session):
        self._session = session

    def submitted_selections(self, attempt_id: UUID) -> dict[UUID, list[UUID]]:
        rows = self._session.exec(
            select(ExamResponse).where(
                ExamResponse.attempt_id == attempt_id,
                ExamResponse.is_submitted.is_(True),
            )
        ).all()
        selections: dict[UUID, list[UUID]] = {}
        for row in rows:
            if row.selected_option_ids:
                selections[row.question_version_id] = [
                    UUID(item) for item in row.selected_option_ids
                ]
        return selections


def feedback_permitted(attempt: ExamAttempt, stage: str) -> bool:
    """Single disclosure gate (AC4): who may see correctness right now.

    - ``per_question`` stage: only in ``immediate`` mode, and only while the
      attempt is still in progress.
    - ``final_results`` stage: any submitted attempt — deferred mode permits
      disclosure from that point on.
    """
    if attempt.status == "submitted":
        return stage == "final_results"
    return stage == "per_question" and attempt.feedback_mode == "immediate"


class ExamAttemptService:
    """Owns saved responses, per-question submits, and final submission."""

    def __init__(self, session: Session):
        self._session = session
        # The service is request-scoped. Capture this operation's revision,
        # not a later revision observed after releasing the database lock.
        self.last_saved_revision: int | None = None

    def _lock_attempt(
        self,
        attempt: ExamAttempt,
        *,
        expected_revision: int | None = None,
        shared: bool = False,
    ) -> ExamAttempt:
        locked = self._session.exec(
            select(ExamAttempt)
            .where(ExamAttempt.id == attempt.id)
            .with_for_update(read=shared)
            .execution_options(populate_existing=True)
        ).first()
        if locked is None:
            raise AttemptQuestionNotFoundError("Exam attempt not found")
        if (
            expected_revision is not None
            and locked.recovery_revision != expected_revision
        ):
            raise RecoveryRevisionConflictError("Exam progress changed elsewhere")
        return locked

    def _commit_revision(self, attempt: ExamAttempt) -> None:
        # Call only while holding the exclusive attempt lock. The mutation
        # and revision increment are committed in the SAME transaction.
        attempt.recovery_revision += 1
        self._session.add(attempt)
        revision = attempt.recovery_revision
        self._session.commit()
        self.last_saved_revision = revision

    # ------------------------------------------------------------------
    # Reading
    # ------------------------------------------------------------------

    def get_attempt(self, attempt_id: UUID) -> ExamAttempt:
        attempt = self._session.get(ExamAttempt, attempt_id)
        if attempt is None:
            raise LookupError("Exam attempt not found")
        return attempt

    def get_owned_attempt(self, *, attempt_id: UUID, learner_id: UUID) -> ExamAttempt:
        attempt = self.get_attempt(attempt_id)
        if attempt.user_id != learner_id:
            # Identical result for absent and foreign attempts: no probing.
            raise LookupError("Exam attempt not found")
        return attempt

    def response_blocks(self, attempt: ExamAttempt) -> dict[UUID, dict]:
        """Saved-response payloads for the resume endpoint, keyed by version.

        ``is_correct`` is included only when disclosure is permitted, so the
        resume payload never hints at correctness for an in-progress
        attempt in either feedback mode.
        """
        # Hold a shared attempt lock until the resume request ends: position,
        # answer rows, flags and revision belong to one coherent snapshot.
        attempt = self._lock_attempt(attempt, shared=True)
        rows = self._session.exec(
            select(ExamResponse)
            .where(ExamResponse.attempt_id == attempt.id)
            .execution_options(populate_existing=True)
        ).all()
        release = feedback_permitted(attempt, "final_results")
        blocks: dict[UUID, dict] = {}
        for row in rows:
            block = {
                "question_version_id": row.question_version_id,
                "selected_option_ids": [UUID(item) for item in row.selected_option_ids]
                if row.selected_option_ids
                else None,
                "text_response": row.text_response,
                "is_submitted": row.is_submitted,
                "answered_at": row.answered_at,
            }
            if release:
                block["is_correct"] = row.is_correct
            blocks[row.question_version_id] = block
        return blocks

    def answer_counts(self, attempt: ExamAttempt) -> tuple[int, int]:
        rows = self._session.exec(
            select(ExamResponse.attempt_id).where(ExamResponse.attempt_id == attempt.id)
        ).all()
        answered = len(rows)
        return answered, attempt.question_count - answered

    # ------------------------------------------------------------------
    # Saving (JHEP-32)
    # ------------------------------------------------------------------

    def _pinned_question(
        self, attempt_id: UUID, question_version_id: UUID
    ) -> ExamAttemptQuestion:
        row = self._session.exec(
            select(ExamAttemptQuestion).where(
                ExamAttemptQuestion.attempt_id == attempt_id,
                ExamAttemptQuestion.question_version_id == question_version_id,
            )
        ).first()
        if row is None:
            raise AttemptQuestionNotFoundError("Question not part of this attempt")
        return row

    def resolve_question(
        self, attempt_id: UUID, question_key: UUID
    ) -> ExamAttemptQuestion:
        """Address a pinned question by either contract key.

        The contract (and the frontend mock) path-parameterise questions by
        `attempt_question_id`; the grading engine and earlier integrations
        key by pinned `question_version_id`. This resolver accepts both:
        the `exam_attempt_questions` primary key wins, the version id is
        the fallback. Absence of either raises the generic not-found error
        so foreign/unknown ids are indistinguishable.
        """
        row = self._session.exec(
            select(ExamAttemptQuestion).where(
                ExamAttemptQuestion.attempt_id == attempt_id,
                ExamAttemptQuestion.id == question_key,
            )
        ).first()
        if row is None:
            row = self._session.exec(
                select(ExamAttemptQuestion).where(
                    ExamAttemptQuestion.attempt_id == attempt_id,
                    ExamAttemptQuestion.question_version_id == question_key,
                )
            ).first()
        if row is None:
            raise AttemptQuestionNotFoundError("Question not part of this attempt")
        return row

    def set_question_flag(
        self,
        attempt: ExamAttempt,
        question_key: UUID,
        *,
        flagged_for_review: bool,
    ) -> ExamAttemptQuestion:
        """Set an attempt-specific flag without touching answers or grades."""
        # Serialize flag writes with final submission's update of this row.
        # Refresh the status in case another request has finalized the attempt.
        locked_attempt = self._session.exec(
            select(ExamAttempt)
            .where(ExamAttempt.id == attempt.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).first()
        if locked_attempt is None:
            raise AttemptQuestionNotFoundError("Exam attempt not found")
        if locked_attempt.status != "in_progress":
            raise AttemptAlreadySubmittedError("Attempt already submitted")

        pinned = self.resolve_question(locked_attempt.id, question_key)
        pinned.flagged_for_review = flagged_for_review
        self._session.add(pinned)
        self._session.commit()
        self._session.refresh(pinned)
        return pinned

    def _existing_response(
        self, attempt_id: UUID, question_version_id: UUID
    ) -> ExamResponse | None:
        return self._session.exec(
            select(ExamResponse)
            .where(
                ExamResponse.attempt_id == attempt_id,
                ExamResponse.question_version_id == question_version_id,
            )
            .execution_options(populate_existing=True)
        ).first()

    def save_response(
        self,
        attempt: ExamAttempt,
        question_version_id: UUID,
        *,
        selected_option_ids: list[UUID] | None,
        text_response: str | None,
        submit: bool = False,
        expected_revision: int | None = None,
    ) -> ExamResponse | None:
        """Create/replace/clear one answer atomically with its revision."""
        attempt = self._lock_attempt(attempt, expected_revision=expected_revision)
        if attempt.status != "in_progress":
            raise AttemptAlreadySubmittedError("Attempt already submitted")

        pinned = self._pinned_question(attempt.id, question_version_id)
        question_type, allows_multiple = self._question_meta(question_version_id)
        existing = self._existing_response(attempt.id, question_version_id)

        row = self._stage_response(
            attempt,
            question_version_id,
            pinned=pinned,
            question_type=question_type,
            allows_multiple=allows_multiple,
            existing=existing,
            selected_option_ids=selected_option_ids,
            text_response=text_response,
            submit=submit,
        )
        self._session.flush()
        if row is not None:
            # Read the acknowledgement while still locked. Detach the fully
            # loaded row so a later write cannot alter this confirmation.
            self._session.refresh(row)
            self._session.expunge(row)
        self._commit_revision(attempt)
        return row

    def _stage_response(
        self,
        attempt: ExamAttempt,
        question_version_id: UUID,
        *,
        pinned: ExamAttemptQuestion,
        question_type: str,
        allows_multiple: bool,
        existing: ExamResponse | None,
        selected_option_ids: list[UUID] | None,
        text_response: str | None,
        submit: bool = False,
    ) -> ExamResponse | None:
        """Create/replace/clear one question's saved answer.

        Empty content clears any existing draft (the question becomes
        unanswered). Locked rows (individually submitted questions) are
        immutable; a finally submitted attempt rejects everything.
        """
        if attempt.status != "in_progress":
            raise AttemptAlreadySubmittedError("Attempt already submitted")

        if existing is not None and existing.is_submitted:
            raise QuestionAlreadyLockedError("Question already submitted")

        if question_type == ESSAY_TYPE and text_response is not None:
            if len(text_response) > MAX_TEXT_ANSWER_LENGTH:
                raise InvalidResponseContentError(
                    f"Essay responses cannot exceed {MAX_TEXT_ANSWER_LENGTH} characters"
                )
            if "\x00" in text_response:
                raise InvalidResponseContentError("Essay contains an invalid character")
            try:
                text_response.encode("utf-8")
            except UnicodeEncodeError as exc:
                raise InvalidResponseContentError(
                    "Essay contains an invalid character"
                ) from exc

        has_selections = bool(selected_option_ids)
        has_text = bool(text_response and text_response.strip())

        if not has_selections and not has_text:
            if submit:
                raise NoAnswerContentError("Cannot submit an empty answer")
            if existing is not None:
                self._session.delete(existing)
            return None

        if has_selections and has_text:
            raise InvalidResponseContentError(
                "Provide either option selections or a text answer, not both"
            )
        if has_selections and question_type != MC_TYPE:
            raise InvalidResponseContentError(
                "This question does not accept option selections"
            )
        if has_text and question_type == MC_TYPE:
            raise InvalidResponseContentError(
                "This question does not accept a text answer"
            )

        selections: list[UUID] | None = None
        content: str | None = None
        if has_selections:
            # SQLModel returns scalar values for single-column selects.
            valid_ids = {
                *self._session.exec(
                    select(AnswerOption.id).where(
                        AnswerOption.question_version_id == question_version_id
                    )
                ).all()
            }
            unknown = set(selected_option_ids or []) - valid_ids
            if unknown:
                raise InvalidResponseContentError(
                    "Selections must belong to the presented question version"
                )
            if not allows_multiple and len(selected_option_ids or []) > 1:
                raise InvalidResponseContentError(
                    "Only one option may be selected for this question"
                )
            selections = list(selected_option_ids or [])
        else:
            # Preserve the exact essay, including indentation and line breaks.
            content = (
                text_response
                if question_type == ESSAY_TYPE
                else (text_response or "").strip()
            )

        if existing is not None:
            existing.selected_option_ids = (
                [str(item) for item in selections] if selections else None
            )
            existing.text_response = content
            existing.answered_at = _utcnow()
            if submit:
                existing.is_submitted = True
                existing.question_submitted_at = _utcnow()
            row = existing
        else:
            row = ExamResponse(
                attempt_id=attempt.id,
                question_id=pinned.question_id,
                question_version_id=question_version_id,
                position=pinned.position,
                selected_option_ids=[str(item) for item in selections]
                if selections
                else None,
                text_response=content,
                is_submitted=submit,
                question_submitted_at=_utcnow() if submit else None,
            )
            self._session.add(row)
        return row

    def _question_meta(self, question_version_id: UUID):
        """question_type + allows_multiple_answers of the pinned version."""
        row = self._session.exec(
            select(
                QuestionVersion.question_type,
                QuestionVersion.allows_multiple_answers,
            ).where(QuestionVersion.id == question_version_id)
        ).first()
        if row is None:
            raise AttemptQuestionNotFoundError("Question not part of this attempt")
        question_type, allows_multiple = row
        return question_type, allows_multiple

    # ------------------------------------------------------------------
    # Per-question submit (JHEP-34 flow + JHEP-35 immediate feedback)
    # ------------------------------------------------------------------

    def submit_question(
        self,
        attempt: ExamAttempt,
        question_version_id: UUID,
        *,
        selected_option_ids: list[UUID] | None,
        text_response: str | None,
        expected_revision: int | None = None,
    ) -> dict:
        """Lock and grade a question in one attempt-serialized transaction."""
        attempt = self._lock_attempt(attempt, expected_revision=expected_revision)
        if attempt.status == "submitted":
            raise AttemptAlreadySubmittedError("Attempt already submitted")

        pinned = self._pinned_question(attempt.id, question_version_id)
        question_type, allows_multiple = self._question_meta(question_version_id)
        existing = self._existing_response(attempt.id, question_version_id)
        if existing is not None and existing.is_submitted:
            if (
                question_type == ESSAY_TYPE
                and not selected_option_ids
                and text_response == existing.text_response
            ):
                # A lost success response can be retried without another write.
                feedback = self._essay_feedback(existing)
                revision = attempt.recovery_revision
                self._session.commit()
                self.last_saved_revision = revision
                return feedback
            raise QuestionAlreadyLockedError("Question already submitted")

        row = self._stage_response(
            attempt,
            question_version_id,
            pinned=pinned,
            question_type=question_type,
            allows_multiple=allows_multiple,
            existing=existing,
            selected_option_ids=selected_option_ids,
            text_response=text_response,
            submit=True,
        )
        if row is None:  # pragma: no cover - save_response raises instead
            raise NoAnswerContentError("Cannot submit an empty answer")

        self._session.flush()
        if question_type == ESSAY_TYPE:
            # A submission locks the response but releases no essay feedback.
            # Advance the revision once, in the same transaction as the lock.
            feedback = self._essay_feedback(row)
            self._commit_revision(attempt)
            return feedback

        immediate = feedback_permitted(attempt, "per_question")
        correct = (
            self._correct_options(question_version_id)
            if immediate and question_type == MC_TYPE
            else []
        )
        explanation = self._explanation(question_version_id) if immediate else None

        if immediate and question_type == MC_TYPE and row.is_correct is None:
            # Grade exactly this question once, reusing the trusted engine.
            item = PinnedQuestion(
                question_id=pinned.question_id,
                version_id=pinned.question_version_id,
                question_type=question_type,
                allows_multiple_answers=allows_multiple,
                correct_option_ids=correct,
            )
            outcome = compute_grades(
                [item],
                {
                    question_version_id: [
                        UUID(item) for item in (row.selected_option_ids or [])
                    ]
                },
            )
            grade = outcome.grades[0]
            self._persist_single_grade(attempt, grade)
            row.is_correct = grade.outcome == "correct"
            row.graded_at = _utcnow()
            self._session.add(row)
        elif immediate and question_type != MC_TYPE:
            # Short answers are excluded from automatic grading; the
            # explanation is still released immediately.
            self._persist_single_grade(
                attempt,
                GradedQuestion(
                    question_id=pinned.question_id,
                    version_id=pinned.question_version_id,
                    outcome="ungraded",
                    points_earned=0,
                ),
            )

        feedback = {
            "question_submitted_at": row.question_submitted_at,
            "feedback_released": immediate,
            "is_correct": row.is_correct if immediate else None,
            "correct_option_ids": correct if immediate else None,
            "explanation": explanation if immediate else None,
        }
        # Do not release the lock between locking the answer and grading it.
        self._commit_revision(attempt)
        return feedback

    @staticmethod
    def _essay_feedback(row: ExamResponse) -> dict:
        return {
            "question_submitted_at": row.question_submitted_at,
            "feedback_released": False,
            "is_correct": None,
            "correct_option_ids": None,
            "explanation": None,
        }

    def _persist_single_grade(
        self,
        attempt: ExamAttempt,
        grade,  # GradedQuestion or equivalent minimal duck type
    ) -> None:
        """Persist one per-question grade row; existing rows are immutable."""
        exists = self._session.exec(
            select(ExamQuestionGrade.id).where(
                ExamQuestionGrade.attempt_id == attempt.id,
                ExamQuestionGrade.question_version_id == grade.version_id,
            )
        ).first()
        if exists is not None:
            return
        self._session.add(
            ExamQuestionGrade(
                attempt_id=attempt.id,
                question_id=grade.question_id,
                question_version_id=grade.version_id,
                outcome=grade.outcome,
                points_earned=grade.points_earned,
            )
        )
        self._session.flush()

    def _correct_options(self, question_version_id: UUID) -> list[UUID]:
        rows = self._session.exec(
            select(AnswerOption.id).where(
                AnswerOption.question_version_id == question_version_id,
                AnswerOption.is_correct.is_(True),
            )
        ).all()
        return list(rows)

    def _explanation(self, question_version_id: UUID) -> str | None:
        row = self._session.exec(
            select(QuestionVersion.explanation).where(
                QuestionVersion.id == question_version_id
            )
        ).first()
        return row

    # ------------------------------------------------------------------
    # Navigation (JHEP-32)
    # ------------------------------------------------------------------

    def apply_progress(
        self,
        attempt: ExamAttempt,
        current_position: int,
        *,
        expected_revision: int | None = None,
    ) -> None:
        attempt = self._lock_attempt(attempt, expected_revision=expected_revision)
        if attempt.status == "submitted":
            raise AttemptAlreadySubmittedError("Attempt already submitted")
        if not 1 <= current_position <= attempt.question_count:
            raise InvalidResponseContentError(
                "current_position is outside the exam's question range"
            )
        attempt.current_position = current_position
        self._commit_revision(attempt)

    # ------------------------------------------------------------------
    # Final submission (JHEP-34) and grading trigger
    # ------------------------------------------------------------------

    def final_submit(
        self,
        attempt: ExamAttempt,
        *,
        expected_revision: int | None = None,
    ) -> ExamResult:
        """Submit the attempt and persist its grades in one transaction."""
        try:
            attempt = self._lock_attempt(attempt, expected_revision=expected_revision)
            if attempt.status == "submitted":
                raise AttemptAlreadySubmittedError("Attempt already submitted")
            if attempt.passing_threshold_pct is None:
                raise AttemptNotGradableError("Attempt has no recorded threshold")

            attempt.status = "submitted"
            attempt.submitted_at = _utcnow()
            self._session.add(attempt)
            # Grading must see the submitted status, but other transactions
            # must not see it until grades and response outcomes are durable.
            self._session.flush()

            grading = GradingService(
                self._session, responses=SavedAttemptResponses(self._session)
            )
            result = grading.grade_attempt(attempt.id, commit=False)
            self._mirror_final_outcomes(attempt)
            # Keep the attempt lock until the single commit. The revision
            # advances only if every part of final submission succeeds.
            self._commit_revision(attempt)
        except Exception:
            self._session.rollback()
            raise
        return result

    def _mirror_final_outcomes(self, attempt: ExamAttempt) -> None:
        # Mirror the persisted per-question outcomes onto the responses so
        # the results/review experience has one consistent truth (deferred
        # mode discloses correctness from this moment on).
        outcome_by_version = {
            row.question_version_id: row.outcome
            for row in self._session.exec(
                select(ExamQuestionGrade).where(
                    ExamQuestionGrade.attempt_id == attempt.id
                )
            ).all()
        }
        for row in self._session.exec(
            select(ExamResponse).where(ExamResponse.attempt_id == attempt.id)
        ).all():
            if row.is_correct is not None:
                continue  # Already graded by immediate per-question feedback.
            grade = outcome_by_version.get(row.question_version_id)
            if grade in ("correct", "incorrect"):
                row.is_correct = grade == "correct"
                row.graded_at = _utcnow()
                self._session.add(row)

    # ------------------------------------------------------------------
    # Results (JHEP-35 delivery)
    # ------------------------------------------------------------------

    def results_payload(self, attempt: ExamAttempt) -> dict:
        """Aggregate persisted grades and pinned review previews for HTTP."""
        # Manual grading and final submission acquire the exclusive parent
        # lock before changing grades or the result. A shared lock keeps the
        # score, feedback and pinned review statuses in the same snapshot.
        attempt = self._lock_attempt(attempt, shared=True)
        if attempt.status != "submitted":
            raise AttemptNotSubmittedError("Attempt must be submitted first")
        result = self._session.exec(
            select(ExamResult)
            .where(ExamResult.attempt_id == attempt.id)
            .execution_options(populate_existing=True)
        ).first()
        if result is None:
            raise AttemptNotSubmittedError("Attempt must be submitted first")

        grades = self._session.exec(
            select(ExamQuestionGrade)
            .where(ExamQuestionGrade.attempt_id == attempt.id)
            .execution_options(populate_existing=True)
        ).all()
        counts = defaultdict(int)
        for grade in grades:
            counts[grade.outcome] += 1

        responses = {
            response.question_version_id: response
            for response in self._session.exec(
                select(ExamResponse)
                .where(ExamResponse.attempt_id == attempt.id)
                .execution_options(populate_existing=True)
            ).all()
        }
        pinned_positions = {
            item.question_version_id: item.position
            for item in self._session.exec(
                select(ExamAttemptQuestion).where(
                    ExamAttemptQuestion.attempt_id == attempt.id
                )
            ).all()
        }

        # Load all graded question metadata in one query.
        version_ids = {grade.question_version_id for grade in grades}

        versions = {}
        if version_ids:
            versions = {
                row.id: row
                for row in self._session.exec(
                    select(
                        QuestionVersion.id,
                        QuestionVersion.question_text,
                        QuestionVersion.question_type,
                    ).where(QuestionVersion.id.in_(version_ids))
                ).all()
            }

        # Only pending written grades need the answer-key point limit.
        pending_version_ids = {
            grade.question_version_id
            for grade in grades
            if grade.outcome == "ungraded"
            and grade.question_version_id in versions
            and versions[grade.question_version_id].question_type != MC_TYPE
        }

        max_points_by_version: dict[UUID, int] = {}

        if pending_version_ids:
            key_rows = self._session.exec(
                select(
                    TextAnswerKey.question_version_id,
                    TextAnswerKey.max_points,
                ).where(TextAnswerKey.question_version_id.in_(pending_version_ids))
            ).all()

            for version_id, max_points in key_rows:
                max_points_by_version.setdefault(version_id, max_points)

        questions: list[dict] = []
        pending_count = 0
        for grade in grades:
            version = versions.get(grade.question_version_id)
            if version is None:
                continue
            response = responses.get(grade.question_version_id)
            written = version.question_type != MC_TYPE
            pending = (
                grade.outcome == "ungraded"
                and written
                and response is not None
                and response.is_submitted
                and bool(response.text_response)
            )
            if pending:
                pending_count += 1

            max_points = grade.max_points if grade.outcome == "manually_graded" else 1
            if pending:
                max_points = max_points_by_version.get(version.id, max_points)

            if grade.outcome in ("ungradable", "ungraded") and not pending:
                status = "unavailable"
            elif pending:
                status = "pending_manual_grading"
            else:
                status = "graded"

            questions.append(
                {
                    "attempt_id": attempt.id,
                    "question_version_id": grade.question_version_id,
                    "position": pinned_positions.get(
                        grade.question_version_id,
                        response.position if response is not None else 0,
                    ),
                    "question_text": version.question_text,
                    "response_type": version.question_type,
                    "outcome": grade.outcome,
                    "status": status,
                    "points_earned": grade.points_earned,
                    "max_points": max_points,
                    "feedback": grade.feedback
                    if grade.outcome == "manually_graded"
                    else None,
                    "learner_response": response.text_response
                    if written and response is not None
                    else None,
                }
            )

        grading_complete = pending_count == 0
        answered = len(responses)
        unanswered = attempt.question_count - answered
        return {
            "attempt_id": attempt.id,
            "certification_id": attempt.certification_id,
            "exam_name": attempt.exam_name_snapshot,
            "certification_name": attempt.certification_name_snapshot,
            "status": attempt.status,
            "question_count": attempt.question_count,
            "answered_count": answered,
            "unanswered_count": unanswered,
            "correct_count": counts["correct"],
            "incorrect_count": counts["incorrect"],
            "unanswered_graded_count": counts["unanswered"],
            "ungraded_count": counts["ungraded"],
            "ungradable_count": counts["ungradable"],
            # Gradables: everything except excluded (ungraded/ungradable).
            "graded_count": counts["correct"]
            + counts["incorrect"]
            + counts["unanswered"]
            + counts["manually_graded"],
            "points_earned": result.points_earned,
            "points_possible": result.points_possible,
            "score_percent": float(result.score_pct)
            if result.points_possible > 0
            else None,
            "score_basis": "graded_questions_only",
            "passing_score_percent": attempt.passing_threshold_pct,
            "passed": result.passed if grading_complete else None,
            "grading_complete": grading_complete,
            "pending_manual_grading_count": pending_count,
            "questions": sorted(questions, key=lambda item: item["position"]),
            "review_questions": completed_review_payload(
                self._session, attempt
            ).questions,
            "submitted_at": attempt.submitted_at,
            "graded_at": result.graded_at,
        }
