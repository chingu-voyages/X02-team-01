"""Offline checks for the JHEP-219 synthetic feasibility spike."""

import json

import httpx
import pytest

from scripts.benchmark_short_answer_ai import cases, evaluate, payload, validate_result


def test_fixture_set():
    samples = cases()
    assert len(samples) == 24
    assert len({case.name for case in samples}) == 24
    assert all(len(case.rubric) == len(case.expected) == 2 for case in samples)


def test_request_is_stateless_and_bounded():
    request = payload(cases()[0])
    assert request["store"] is False
    assert request["reasoning"] == {"effort": "none"}
    assert request["max_output_tokens"] == 350
    assert request["text"]["format"]["strict"] is True
    assert "tools" not in request
    assert "previous_response_id" not in request
    assert set(json.loads(request["input"])) == {"question", "rubric", "answer"}


@pytest.mark.parametrize(
    "points", [[2, 0], [-1, 1], [True, 0], [1], [1, 1, 1], [1.0, 0]]
)
def test_reject_invalid_scores(points):
    with pytest.raises(ValueError):
        validate_result(
            {"points": points, "strengths": "", "improvements": ""}, cases()[0]
        )


def test_reject_markup():
    with pytest.raises(ValueError):
        validate_result(
            {"points": [1, 1], "strengths": "<script>", "improvements": ""}, cases()[0]
        )


def test_mock_provider():
    def handler(request):
        assert request.url.host == "api.openai.com"
        return httpx.Response(
            200,
            json={
                "status": "completed",
                "output": [
                    {
                        "type": "message",
                        "content": [
                            {
                                "type": "output_text",
                                "text": json.dumps(
                                    {
                                        "points": [1, 1],
                                        "strengths": "Good",
                                        "improvements": "None",
                                    }
                                ),
                            }
                        ],
                    }
                ],
                "usage": {"input_tokens": 100, "output_tokens": 20},
            },
        )

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        assert evaluate(client, cases()[0])[:3] == ((1, 1), 100, 20)


@pytest.mark.parametrize("status", ["incomplete", "failed"])
def test_incomplete_provider_response(status):
    with httpx.Client(
        transport=httpx.MockTransport(
            lambda _: httpx.Response(200, json={"status": status})
        )
    ) as client:
        with pytest.raises(ValueError):
            evaluate(client, cases()[0])
