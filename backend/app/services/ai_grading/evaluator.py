"""Only entry point for the future authorized short-answer orchestration."""

from __future__ import annotations

from typing import TYPE_CHECKING

from .provider import OpenAIProvider, ProviderConfig
from .schemas import EvaluationUnavailableError, ProvisionalEvaluation, prepare_input

if TYPE_CHECKING:
    import httpx

    from app.models.exam_attempt_question import ExamAttemptQuestion
    from app.models.exam_response import ExamResponse
    from app.models.question_version import QuestionVersion
    from app.models.rubric_criterion import RubricCriterion
    from app.models.text_answer_key import TextAnswerKey


class ShortAnswerEvaluator:
    def __init__(
        self, config: ProviderConfig, *, transport: httpx.BaseTransport | None = None
    ):
        self._config = config
        self._provider = OpenAIProvider(config, transport=transport)

    def evaluate(
        self,
        *,
        response: ExamResponse,
        pinned: ExamAttemptQuestion,
        version: QuestionVersion,
        answer_key: TextAnswerKey,
        criteria: list[RubricCriterion],
    ) -> ProvisionalEvaluation:
        if self._config.enabled is not True:
            raise EvaluationUnavailableError("disabled")
        prepared = prepare_input(response, pinned, version, answer_key, criteria)
        return self._provider.evaluate(prepared)
