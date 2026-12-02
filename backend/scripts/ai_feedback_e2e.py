"""Local-only JHEP-194 browser fixtures and real worker with mock HTTP."""

import argparse
import json
import re
from datetime import UTC, datetime
from uuid import UUID

import httpx
from sqlalchemy import text
from sqlmodel import Session, select

from app.core.config import settings
from app.db.session import engine
from app.models import (
    ExamResponse,
    ShortAnswerAiDispatch,
    ShortAnswerAiEvaluation,
    User,
)
from app.services.ai_grading.provider import ProviderConfig
from app.services.ai_grading.worker import candidate_statement, tick
from scripts.seed_essay_e2e import create_fixture_rows, validate_seed_target


def require_qa_database() -> None:
    validate_seed_target(engine.url)
    name = engine.url.database or ""
    if not re.fullmatch(r"jhep194_qa_\d+", name):
        raise RuntimeError("A dedicated jhep194_qa_<digits> database is required")
    if settings.postgres_db != name:
        raise RuntimeError("Database configuration mismatch")
    with engine.connect() as connection:
        if connection.execute(text("SELECT current_database()")).scalar_one() != name:
            raise RuntimeError("Connected database mismatch")


def seed(mode: str) -> dict:
    with Session(engine) as session, session.begin():
        fixture = create_fixture_rows(session, mode)
        reviewer = session.exec(
            select(User).where(User.email == fixture["reviewer_email"])
        ).one()
        reviewer.grade_short_answers = True
        session.add(reviewer)
        return fixture


def run_worker(attempt_id: UUID, version_id: UUID, scenario: str) -> dict:
    # No real credential is read, and all HTTP traffic uses MockTransport.
    start_at = datetime(2000, 1, 1, tzinfo=UTC)
    with Session(engine) as session:
        candidate = session.exec(candidate_statement(start_at)).first()
        if candidate is not None and (
            candidate[0].attempt_id != attempt_id
            or candidate[0].question_version_id != version_id
        ):
            raise RuntimeError("Unexpected queued response in dedicated QA database")
    calls = 0

    def provider(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if scenario in {"idle", "screened"}:
            raise AssertionError("Ineligible response reached HTTP")
        body = json.loads(request.content)
        prepared = json.loads(body["input"])
        assert prepared["answer"] == "Retains work"
        assert body["store"] is False
        assert "tools" not in body
        if scenario == "failure":
            return httpx.Response(429)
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
                "usage": {"input_tokens": 450, "output_tokens": 80},
            },
        )

    outcome = tick(
        engine,
        config=ProviderConfig(enabled=True, api_key="synthetic-test-key"),
        start_at=start_at,
        transport=httpx.MockTransport(provider),
    )
    with Session(engine) as session:
        dispatches = session.exec(
            select(ShortAnswerAiDispatch).where(
                ShortAnswerAiDispatch.attempt_id == attempt_id
            )
        ).all()
        evaluation = session.get(ShortAnswerAiEvaluation, (attempt_id, version_id))
        response = session.exec(
            select(ExamResponse).where(
                ExamResponse.attempt_id == attempt_id,
                ExamResponse.question_version_id == version_id,
            )
        ).first()
        return {
            "outcome": outcome,
            "calls": calls,
            "dispatch_count": len(dispatches),
            "reserved": sum(row.reserved_microusd for row in dispatches),
            "score": evaluation.provisional_score if evaluation else None,
            "answer": response.text_response if response else None,
        }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-local", action="store_true", required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    seed_parser = commands.add_parser("seed")
    seed_parser.add_argument("--mode", choices=("immediate", "deferred"), required=True)
    worker_parser = commands.add_parser("worker")
    worker_parser.add_argument("--attempt", type=UUID, required=True)
    worker_parser.add_argument("--version", type=UUID, required=True)
    worker_parser.add_argument(
        "--scenario", choices=("ready", "failure", "screened", "idle"), required=True
    )
    args = parser.parse_args()
    require_qa_database()
    result = (
        seed(args.mode)
        if args.command == "seed"
        else run_worker(args.attempt, args.version, args.scenario)
    )
    print(json.dumps(result))


if __name__ == "__main__":
    main()
