"""Validate interrupted AI worker recovery in the performance database."""

from collections import Counter
from datetime import UTC, datetime
from uuid import UUID

import httpx
from sqlalchemy import text
from sqlmodel import Session, select

from app.db.session import engine
from app.models import (
    ShortAnswerAiDispatch,
    ShortAnswerAiEvaluation,
)
from app.services.ai_grading.limits import RESERVATION_MICRO_USD
from app.services.ai_grading.provider import ProviderConfig
from app.services.ai_grading.worker import candidate_statement, tick
from scripts.run_performance_ai import (
    BASE_URL,
    create_exam_fixture,
    queue_responses,
    request,
)
from scripts.seed_performance import require_performance_database

START_AT = datetime(2000, 1, 1, tzinfo=UTC)

CONFIG = ProviderConfig(
    enabled=True,
    api_key="synthetic-recovery-key",
)


class SimulatedWorkerInterruptionError(RuntimeError):
    """Interrupt the worker after its dispatch reservation commits."""


def main() -> None:
    require_performance_database()

    with Session(engine) as session:
        identity = session.execute(
            text("SELECT current_database(), current_user")
        ).one()

        assert identity == ("jhep249_perf", "jhep249")

        assert session.exec(candidate_statement(START_AT)).first() is None

        existing = session.exec(select(ShortAnswerAiEvaluation)).all()

        assert Counter(row.status for row in existing) == {
            "ready": 10,
            "unavailable": 1,
        }

        assert len(session.exec(select(ShortAnswerAiDispatch)).all()) == 11

    fixture = create_exam_fixture()

    learner = {
        "email": fixture["email"],
        "password": fixture["password"],
    }

    calls = 0

    with httpx.Client(
        base_url=BASE_URL,
        timeout=15,
        trust_env=False,
        follow_redirects=False,
    ) as client:
        job = queue_responses(
            client,
            [learner],
            fixture,
        )[0]

        key = (
            UUID(job["attempt_id"]),
            UUID(job["version_id"]),
        )

        def interrupted_provider(_request):
            nonlocal calls
            calls += 1

            # Verify that the reservation is already durable.
            with Session(engine) as session:
                dispatch = session.get(ShortAnswerAiDispatch, key)

                evaluation = session.get(ShortAnswerAiEvaluation, key)

                assert dispatch is not None
                assert evaluation is not None

                assert dispatch.reserved_microusd == RESERVATION_MICRO_USD

                assert evaluation.status == "processing"

            raise SimulatedWorkerInterruptionError("Synthetic worker interruption")

        try:
            outcome = tick(
                engine,
                config=CONFIG,
                start_at=START_AT,
                transport=httpx.MockTransport(interrupted_provider),
            )

        except SimulatedWorkerInterruptionError:
            print("Simulated worker interruption: passed")

        else:
            raise RuntimeError(f"Expected worker interruption, got {outcome}")

        assert calls == 1

        with Session(engine) as session:
            evaluation = session.get(ShortAnswerAiEvaluation, key)

            assert evaluation.status == "processing"

        print("Interrupted claim persisted: passed")

        feedback = request(
            client,
            "GET",
            job["feedback_path"],
            headers=job["headers"],
        )

        assert feedback["state"] == "processing"

        print("Learner processing state: passed")

        def unexpected_provider(_request):
            nonlocal calls
            calls += 1

            raise AssertionError("Interrupted provider request was repeated.")

        # A subsequent worker tick performs recovery.
        outcome = tick(
            engine,
            config=CONFIG,
            start_at=START_AT,
            transport=httpx.MockTransport(unexpected_provider),
        )

        assert outcome == "idle"
        assert calls == 1

        print("Worker resumed without duplicate dispatch: passed")

        feedback = request(
            client,
            "GET",
            job["feedback_path"],
            headers=job["headers"],
        )

        assert feedback["state"] == "unavailable"

        results = request(
            client,
            "GET",
            job["results_path"],
            headers=job["headers"],
        )

        assert results["grading_complete"] is False
        assert results["pending_manual_grading_count"] == 1

        print("Manual grading fallback: passed")

    with Session(engine) as session:
        evaluation = session.get(ShortAnswerAiEvaluation, key)

        dispatch = session.get(ShortAnswerAiDispatch, key)

        assert evaluation.status == "unavailable"
        assert evaluation.claim_token is None
        assert evaluation.provisional_score is None
        assert evaluation.completed_at is not None

        assert dispatch.reserved_microusd == RESERVATION_MICRO_USD

        dispatches = session.exec(select(ShortAnswerAiDispatch)).all()

        evaluations = session.exec(select(ShortAnswerAiEvaluation)).all()

        assert len(dispatches) == 12
        assert len(evaluations) == 12

        assert Counter(row.status for row in evaluations) == {
            "ready": 10,
            "unavailable": 2,
        }

        assert (
            sum(row.reserved_microusd for row in dispatches)
            == 12 * RESERVATION_MICRO_USD
        )

    print("\nAI RECOVERY RESULTS")
    print(f"Mock provider calls: {calls}")
    print("Duplicate provider calls: 0")
    print("Interrupted claims recovered: 1")
    print("Remaining processing claims: 0")
    print("Budget reservation preserved: yes")
    print("Manual grading preserved: yes")
    print("Real provider requests: 0")
    print("All AI recovery checks passed.")


if __name__ == "__main__":
    main()
