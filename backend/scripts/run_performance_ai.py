"""JHEP-249 isolated AI worker reliability and backlog benchmark."""

from __future__ import annotations

import argparse
import json
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import httpx
from sqlalchemy import text
from sqlmodel import Session, select

from app.db.session import engine
from app.models import (
    PracticeExam,
    ShortAnswerAiDispatch,
    ShortAnswerAiEvaluation,
)
from app.services.ai_grading.limits import RESERVATION_MICRO_USD
from app.services.ai_grading.provider import MODEL, ProviderConfig
from app.services.ai_grading.worker import (
    LOCK_KEY,
    candidate_statement,
    tick,
)
from scripts.seed_essay_e2e import create_fixture_rows
from scripts.seed_performance import require_performance_database

BASE_URL = "http://127.0.0.1:8049/api/v1"
ANSWER = "Retains work"
JOB_COUNT = 11
MOCK_DELAY_SECONDS = 0.25


def require_clean_ai_queue() -> None:
    require_performance_database()

    with Session(engine) as session:
        database, username = session.execute(
            text("SELECT current_database(), current_user")
        ).one()

        if (database, username) != ("jhep249_perf", "jhep249"):
            raise RuntimeError("Unexpected database identity.")

        if session.exec(select(ShortAnswerAiDispatch)).first():
            raise RuntimeError(
                "Existing AI dispatch records found. "
                "Inspect previous results before rerunning."
            )

        if session.exec(select(ShortAnswerAiEvaluation)).first():
            raise RuntimeError("Existing AI evaluations found.")

        if session.exec(candidate_statement(datetime(2000, 1, 1, tzinfo=UTC))).first():
            raise RuntimeError("Unexpected existing AI backlog.")


def create_exam_fixture() -> dict:
    with Session(engine) as session, session.begin():
        fixture = create_fixture_rows(session, "immediate")

        exam = PracticeExam(
            certification_id=UUID(fixture["certification_id"]),
            category_id=UUID(fixture["category_id"]),
            name="JHEP-249 AI Reliability",
            question_count=1,
            short_answer_count=1,
            essay_count=0,
            status="published",
        )

        session.add(exam)
        session.flush()

        fixture["practice_exam_id"] = str(exam.id)
        fixture["question_count"] = 1

        return fixture


def request(client, method, path, expected=200, **kwargs):
    response = client.request(method, path, **kwargs)

    if response.status_code != expected:
        raise RuntimeError(
            f"{method} {path}: expected HTTP {expected}, "
            f"received {response.status_code}"
        )

    return response.json()


def queue_responses(client, learners, fixture):
    jobs = []

    for index, learner in enumerate(learners, 1):
        login = request(
            client,
            "POST",
            "/auth/login",
            json={
                "email": learner["email"],
                "password": learner["password"],
            },
        )

        assert login["learner"]["role"] == "learner"
        assert not login["mfa_required"]

        headers = {"Authorization": f"Bearer {login['access_token']}"}

        created = request(
            client,
            "POST",
            "/exams",
            expected=201,
            headers=headers,
            json={
                "practice_exam_id": fixture["practice_exam_id"],
                "certification_id": fixture["certification_id"],
                "category_id": fixture["category_id"],
                "question_count": 1,
            },
        )

        attempt_id = created["attempt_id"]
        question = created["questions"][0]

        assert len(created["questions"]) == 1
        assert question["question_type"] == "short_answer"

        version_id = question["id"]
        attempt_path = f"/exams/{attempt_id}"
        response_path = f"{attempt_path}/responses/{version_id}"

        resumed = request(
            client,
            "GET",
            attempt_path,
            headers=headers,
        )

        submitted = request(
            client,
            "POST",
            f"{response_path}/submit",
            headers=headers,
            json={
                "selected_option_ids": None,
                "text_response": ANSWER,
                "expected_revision": resumed["recovery_revision"],
            },
        )

        finalized = request(
            client,
            "POST",
            f"{attempt_path}/submit",
            headers=headers,
            json={
                "expected_revision": submitted["recovery_revision"],
            },
        )

        assert finalized["status"] == "submitted"
        assert finalized["answered_count"] == 1

        feedback_path = f"{response_path}/ai-feedback"

        feedback = request(
            client,
            "GET",
            feedback_path,
            headers=headers,
        )

        assert feedback["state"] == "pending", feedback["state"]

        jobs.append(
            {
                "attempt_id": attempt_id,
                "version_id": version_id,
                "headers": headers,
                "feedback_path": feedback_path,
                "results_path": f"{attempt_path}/results",
            }
        )

        print(f"AI job {index}/{JOB_COUNT}: queued")

    return jobs


def run_benchmark(learner_fixture: Path) -> None:
    require_clean_ai_queue()

    source = json.loads(learner_fixture.read_text())

    assert source["database"] == "jhep249_perf"
    assert len(source["learners"]) >= 10

    learners = source["learners"][:10]

    fixture = create_exam_fixture()

    learners.append(
        {
            "email": fixture["email"],
            "password": fixture["password"],
        }
    )

    start_at = datetime(2000, 1, 1, tzinfo=UTC)

    calls = 0
    outcomes = Counter()
    durations = []

    def provider(http_request):
        nonlocal calls

        calls += 1

        payload = json.loads(http_request.content)
        prepared = json.loads(payload["input"])

        assert payload["store"] is False
        assert prepared["answer"] == ANSWER
        assert "tools" not in payload

        time.sleep(MOCK_DELAY_SECONDS)

        # Simulate one provider rate-limit failure.
        if calls == 3:
            return httpx.Response(429)

        return httpx.Response(
            200,
            json={
                "status": "completed",
                "model": MODEL,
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
                                        "points": [1],
                                        "strengths": "Identifies retaining work.",
                                        "improvements": "Explain the next action.",
                                        "needs_manual_review": False,
                                    }
                                ),
                            }
                        ],
                    }
                ],
                "usage": {
                    "input_tokens": 450,
                    "output_tokens": 80,
                },
            },
        )

    def worker_tick():
        started = time.monotonic()

        outcome = tick(
            engine,
            config=ProviderConfig(
                enabled=True,
                api_key="synthetic-performance-key",
            ),
            start_at=start_at,
            transport=httpx.MockTransport(provider),
        )

        durations.append(time.monotonic() - started)

        return outcome

    with httpx.Client(
        base_url=BASE_URL,
        timeout=15,
        trust_env=False,
        follow_redirects=False,
    ) as client:
        jobs = queue_responses(client, learners, fixture)

        # Verify the worker refuses to dispatch while another
        # cooperating worker owns its PostgreSQL advisory lock.
        with engine.connect() as connection:
            connection.execute(
                text("SELECT pg_advisory_lock(:key)"),
                {"key": LOCK_KEY},
            )

            try:
                assert worker_tick() == "busy"
                assert calls == 0

                print("Worker advisory lock: passed")
            finally:
                connection.execute(
                    text("SELECT pg_advisory_unlock(:key)"),
                    {"key": LOCK_KEY},
                )
                connection.commit()

        started = time.monotonic()

        for index in range(10):
            outcome = worker_tick()

            expected = "unavailable" if index == 2 else "ready"

            assert outcome == expected, (outcome, expected)

            outcomes[outcome] += 1

            print(f"Worker dispatch {index + 1}: {outcome}")

        assert calls == 10

        # The eleventh job must be delayed by the pacing policy.
        assert worker_tick() == "delayed"
        assert calls == 10

        print("Rolling-minute limit: passed")
        print("Waiting for the local dispatch window to reopen.")

        deadline = time.monotonic() + 75

        while time.monotonic() < deadline:
            time.sleep(2)
            outcome = worker_tick()

            if outcome == "ready":
                outcomes[outcome] += 1
                break

            assert outcome == "delayed", outcome
        else:
            raise RuntimeError("AI backlog did not recover.")

        assert worker_tick() == "idle"
        assert calls == JOB_COUNT

        elapsed = time.monotonic() - started

        states = Counter()

        for job in jobs:
            feedback = request(
                client,
                "GET",
                job["feedback_path"],
                headers=job["headers"],
            )

            states[feedback["state"]] += 1

            # AI guidance must not expose administrator-only scores.
            assert "provisional_score" not in feedback

            results = request(
                client,
                "GET",
                job["results_path"],
                headers=job["headers"],
            )

            # AI feedback must not finalize the human grade.
            assert results["grading_complete"] is False
            assert results["pending_manual_grading_count"] == 1

        assert states == Counter({"ready": 10, "unavailable": 1})

        assert outcomes == states

    with Session(engine) as session:
        dispatches = session.exec(select(ShortAnswerAiDispatch)).all()

        evaluations = session.exec(select(ShortAnswerAiEvaluation)).all()

        assert len(dispatches) == JOB_COUNT
        assert len(evaluations) == JOB_COUNT

        assert (
            len({(row.attempt_id, row.question_version_id) for row in dispatches})
            == JOB_COUNT
        )

        assert {
            (str(row.attempt_id), str(row.question_version_id)) for row in dispatches
        } == {(job["attempt_id"], job["version_id"]) for job in jobs}

        assert Counter(row.status for row in evaluations) == states

        assert (
            sum(row.reserved_microusd for row in dispatches)
            == JOB_COUNT * RESERVATION_MICRO_USD
        )

        assert all(
            row.provisional_score == 1 for row in evaluations if row.status == "ready"
        )

    print("\nAI PERFORMANCE RESULTS")
    print(f"Queued jobs: {JOB_COUNT}")
    print(f"Mock provider calls: {calls}")
    print(f"Ready evaluations: {states['ready']}")
    print(f"Unavailable evaluations: {states['unavailable']}")
    print(f"Backlog drain duration: {elapsed:.2f}s")
    print(f"Maximum worker tick: {max(durations):.3f}s")
    print(f"Dispatch reservations: {len(dispatches)}")
    print("Duplicate dispatches: 0")
    print("Unexpected provider retries: 0")
    print("Real provider requests: 0")
    print("All AI reliability checks passed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)

    parser.add_argument(
        "--confirm-local",
        action="store_true",
    )

    parser.add_argument(
        "--fixture",
        type=Path,
        required=True,
    )

    args = parser.parse_args()

    if not args.confirm_local:
        parser.error("--confirm-local is required.")

    run_benchmark(args.fixture.resolve())


if __name__ == "__main__":
    main()
