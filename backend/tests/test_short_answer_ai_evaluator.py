"""Offline JHEP-220 tests; no credentials, database or provider requests."""

import json
from types import SimpleNamespace

import httpx
import pytest

from app.services.ai_grading.evaluator import ShortAnswerEvaluator
from app.services.ai_grading.provider import ENDPOINT, ProviderConfig
from app.services.ai_grading.schemas import EvaluationUnavailableError


@pytest.fixture
def records():
    return {
        "response": SimpleNamespace(
            attempt_id="attempt-private",
            question_id="question-private",
            question_version_id="version-private",
            is_submitted=True,
            selected_option_ids=None,
            text_response="It protects information in transit.",
        ),
        "pinned": SimpleNamespace(
            attempt_id="attempt-private",
            question_id="question-private",
            question_version_id="version-private",
        ),
        "version": SimpleNamespace(
            id="version-private",
            question_id="question-private",
            question_type="short_answer",
            ai_assistance_enabled=True,
            review_status="approved",
            question_text="What does HTTPS protect?",
        ),
        "answer_key": SimpleNamespace(
            question_version_id="version-private",
            expected_answer="Confidentiality and integrity.",
            max_points=5,
        ),
        "criteria": [
            SimpleNamespace(
                question_version_id="version-private",
                position=2,
                name="Integrity",
                points=2,
            ),
            SimpleNamespace(
                question_version_id="version-private",
                position=1,
                name="Confidentiality",
                points=3,
            ),
        ],
    }


def feedback(**overrides):
    return {
        "points": [2, 0],
        "strengths": "Identifies protection in transit.",
        "improvements": "Explain integrity protection.",
        "needs_manual_review": False,
        **overrides,
    }


def envelope(value=None):
    return {
        "status": "completed",
        "model": "gpt-6-luna",
        "output": [
            {
                "type": "message",
                "role": "assistant",
                "status": "completed",
                "content": [
                    {
                        "type": "output_text",
                        "text": json.dumps(feedback() if value is None else value),
                    }
                ],
            }
        ],
        "usage": {"input_tokens": 450, "output_tokens": 80},
    }


def evaluator(handler, *, enabled=True, key="synthetic-test-key"):
    return ShortAnswerEvaluator(
        ProviderConfig(enabled=enabled, api_key=key),
        transport=httpx.MockTransport(handler),
    )


def forbidden(_request):
    pytest.fail("Ineligible or disabled evaluation contacted provider")


def test_weighted_rubric_and_minimal_payload(records):
    def handler(request):
        assert str(request.url) == ENDPOINT
        assert request.method == "POST"
        assert request.headers["Authorization"] == "Bearer synthetic-test-key"
        body = json.loads(request.content)
        assert body["model"] == "gpt-6-luna"
        assert body["store"] is False
        assert body["max_output_tokens"] == 350
        assert body["text"]["format"]["strict"] is True
        assert "tools" not in body
        assert "previous_response_id" not in body
        data = json.loads(body["input"])
        assert set(data) == {"question", "answer", "model_answer", "rubric"}
        assert [item["max_points"] for item in data["rubric"]] == [3, 2]
        assert "private" not in body["input"]
        return httpx.Response(200, json=envelope())

    result = evaluator(handler).evaluate(**records)
    assert result.points == (2, 0)
    assert result.provisional_score == 2
    assert result.input_tokens == 450
    assert result.output_tokens == 80
    assert not hasattr(result, "final_grade")
    assert records["response"].text_response == "It protects information in transit."


def test_disabled_by_default(records):
    service = ShortAnswerEvaluator(
        ProviderConfig(), transport=httpx.MockTransport(forbidden)
    )
    with pytest.raises(EvaluationUnavailableError, match="disabled"):
        service.evaluate(**records)


def test_no_key(records):
    with pytest.raises(EvaluationUnavailableError, match="provider_not_configured"):
        evaluator(forbidden, key=" ").evaluate(**records)
    assert "synthetic-test-key" not in repr(
        ProviderConfig(enabled=True, api_key="synthetic-test-key")
    )


@pytest.mark.parametrize(
    ("record", "field", "value"),
    [
        ("version", "ai_assistance_enabled", False),
        ("answer_key", "expected_answer", None),
        ("version", "question_type", "essay"),
        ("version", "question_type", "multiple_choice"),
        ("version", "question_type", "multiple_select"),
        ("version", "review_status", "pending"),
        ("response", "is_submitted", False),
        ("response", "selected_option_ids", ["option"]),
        ("response", "attempt_id", "other-attempt"),
        ("response", "question_version_id", "other-version"),
        ("version", "question_id", "other-question"),
        ("version", "id", "other-version"),
        ("answer_key", "question_version_id", "other-version"),
        ("answer_key", "max_points", 6),
        ("answer_key", "max_points", True),
        ("response", "text_response", "  "),
        ("response", "text_response", "Contact alice@example.test"),
        ("response", "text_response", "password: actual-secret"),
        ("response", "text_response", "123-45-6789"),
        ("response", "text_response", "text\x00more"),
        ("response", "text_response", "x" * 6001),
    ],
)
def test_ineligible_records_never_call_provider(records, record, field, value):
    setattr(records[record], field, value)
    with pytest.raises(EvaluationUnavailableError):
        evaluator(forbidden).evaluate(**records)


@pytest.mark.parametrize("problem", ["missing", "foreign", "duplicate", "negative"])
def test_invalid_rubrics(records, problem):
    criteria = records["criteria"]
    if problem == "missing":
        criteria.clear()
    elif problem == "foreign":
        criteria[0].question_version_id = "other-version"
    elif problem == "duplicate":
        criteria[0].position = criteria[1].position
    else:
        criteria[0].points = -1
    with pytest.raises(EvaluationUnavailableError, match="invalid_rubric"):
        evaluator(forbidden).evaluate(**records)


@pytest.mark.parametrize(
    "overrides",
    [
        {"points": [4, 0]},
        {"points": [-1, 0]},
        {"points": [1, 3]},
        {"points": [True, 0]},
        {"points": [1.0, 0]},
        {"points": [1]},
        {"points": [1, 0, 0]},
        {"points": ["1", 0]},
        {"final_grade": 5},
        {"strengths": "<script>alert(1)</script>"},
        {"strengths": "x" * 601},
        {"strengths": "alice@example.test"},
        {"strengths": "", "improvements": ""},
        {"needs_manual_review": "false"},
        {"needs_manual_review": True},
    ],
)
def test_bad_feedback_rejected(records, overrides):
    def handler(_request):
        return httpx.Response(200, json=envelope(feedback(**overrides)))

    with pytest.raises(EvaluationUnavailableError):
        evaluator(handler).evaluate(**records)


@pytest.mark.parametrize(
    "kind",
    ["incomplete", "refusal", "tool", "bad_model", "usage", "duplicate_json"],
)
def test_bad_envelope_rejected(records, kind):
    body = envelope()
    if kind == "incomplete":
        body["status"] = "incomplete"
    elif kind == "refusal":
        body["output"][0]["content"][0]["type"] = "refusal"
    elif kind == "tool":
        body["output"].append({"type": "function_call"})
    elif kind == "bad_model":
        body["model"] = "different-model"
    elif kind == "usage":
        body["usage"]["output_tokens"] = 351
    else:
        body["output"][0]["content"][0]["text"] = '{"points":[],"points":[2,0]}'
    with pytest.raises(EvaluationUnavailableError):
        evaluator(lambda _: httpx.Response(200, json=body)).evaluate(**records)


@pytest.mark.parametrize("status", [301, 401, 403, 429, 500, 503])
def test_no_retries_or_redirects(records, status):
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(
            status, headers={"Location": "https://example.test"}, text="secret body"
        )

    with pytest.raises(EvaluationUnavailableError) as exc:
        evaluator(handler).evaluate(**records)
    assert "secret body" not in str(exc.value)
    assert len(calls) == 1


def test_timeout_is_sanitized(records):
    def handler(_request):
        raise httpx.ReadTimeout("sensitive error")

    with pytest.raises(EvaluationUnavailableError, match="^provider_timeout$"):
        evaluator(handler).evaluate(**records)


def test_oversize_output_rejected(records):
    with pytest.raises(EvaluationUnavailableError, match="provider_response_too_large"):
        evaluator(lambda _: httpx.Response(200, content=b"x" * 65537)).evaluate(
            **records
        )


@pytest.mark.parametrize("flag", [None, "false", "1", "yes", "invalid", ""])
def test_environment_config_fails_closed(monkeypatch, flag):
    if flag is None:
        monkeypatch.delenv("AI_SHORT_ANSWER_ENABLED", raising=False)
    else:
        monkeypatch.setenv("AI_SHORT_ANSWER_ENABLED", flag)
    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-test-key")
    config = ProviderConfig.from_env()
    assert config.enabled is False
    assert "synthetic-test-key" not in repr(config)


def test_environment_config_explicit_opt_in(monkeypatch):
    monkeypatch.setenv("AI_SHORT_ANSWER_ENABLED", "true")
    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-test-key")
    config = ProviderConfig.from_env()
    assert config.enabled is True
    assert config.api_key == "synthetic-test-key"
