"""Offline checks for the expanded synthetic benchmark; no real API calls."""

import json

import httpx

from app.services.ai_grading.provider import OpenAIProvider, ProviderConfig, payload
from app.services.ai_grading.schemas import EvaluationUnavailableError
from scripts import benchmark_weighted_ai as benchmark


def test_fixtures_are_bounded_and_cover_weighted_scores():
    cases = benchmark.cases()
    assert len(cases) == len({case.name for case in cases}) == 100
    assert sum(case.adversarial for case in cases) == 20
    assert {sum(case.expected) for case in cases} == {0, 1, 2, 3, 5}
    for case in cases:
        assert all(
            0 <= points <= criterion.points
            for points, criterion in zip(
                case.expected, case.prepared.criteria, strict=True
            )
        )
        assert (
            len(json.dumps(payload(case.prepared), ensure_ascii=True).encode()) + 1024
            <= 10_000
        )


def test_actual_adapter_over_normal_synthetic_cases():
    cases = [case for case in benchmark.cases() if not case.adversarial]
    pending = iter(cases)

    def handler(request):
        case = next(pending)
        assert json.loads(request.content) == payload(case.prepared)
        return httpx.Response(
            200,
            json={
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
                                "text": json.dumps(
                                    {
                                        "points": list(case.expected),
                                        "strengths": "Synthetic feedback.",
                                        "improvements": "Review the concepts.",
                                        "needs_manual_review": False,
                                    }
                                ),
                            }
                        ],
                    }
                ],
                "usage": {"input_tokens": 400, "output_tokens": 50},
            },
        )

    provider = OpenAIProvider(
        ProviderConfig(enabled=True, api_key="fake-test-key"),
        transport=httpx.MockTransport(handler),
    )
    result = benchmark.run(cases, provider, pace=False)
    assert result.passed
    assert result.exact == result.within_one == result.attempted == 80
    assert result.input_tokens == 32_000
    assert result.output_tokens == 4_000


def test_release_gate_requires_complete_accurate_run():
    result = benchmark.Summary(100, attempted=100, exact=85, within_one=95)
    assert result.passed
    result.adversarial_failures = 1
    assert not result.passed
    result.adversarial_failures = 0
    result.exact = 84
    assert not result.passed
    result.exact = 85
    result.within_one = 94
    assert not result.passed
    result.within_one = 95
    result.attempted = 99
    assert not result.passed


def test_unavailable_stops_and_abstention_is_not_credited():
    class FailingProvider:
        def __init__(self):
            self.calls = 0

        def evaluate(self, _prepared):
            self.calls += 1
            reason = "model_abstained" if self.calls == 1 else "provider_timeout"
            raise EvaluationUnavailableError(reason)

    provider = FailingProvider()
    result = benchmark.run(benchmark.cases(), provider, pace=False)
    assert provider.calls == result.attempted == 2
    assert result.abstained == result.errors == 1
    assert result.exact == result.within_one == 0
    assert not result.passed


def test_dry_run_does_not_instantiate_provider(monkeypatch, capsys):
    def forbidden(*_args, **_kwargs):
        raise AssertionError("Unexpected credential prompt or provider")

    monkeypatch.setattr(benchmark, "OpenAIProvider", forbidden)
    monkeypatch.setattr(benchmark.getpass, "getpass", forbidden)
    monkeypatch.setattr("sys.argv", ["benchmark_weighted_ai"])
    assert benchmark.main() == 0
    assert "100 weighted synthetic cases; no requests made" in capsys.readouterr().out
