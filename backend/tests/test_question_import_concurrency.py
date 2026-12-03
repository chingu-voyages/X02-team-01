"""JHEP-235: overlapping import confirmations on independent PostgreSQL sessions."""

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic

import pytest
from sqlalchemy import event, text
from sqlmodel import Session, select
from test_question_import_postgres import (
    create_ready_batch,
    create_user,
    normalized_mc,
    seed_catalog,
)
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.core.roles import UserRole
from app.models.answer_option import AnswerOption
from app.models.question import Question
from app.models.question_import_batch import QuestionImportBatch
from app.models.question_import_row import QuestionImportRow
from app.models.question_version import QuestionVersion
from app.models.user import User
from app.services.question_import_commit_service import (
    QuestionImportCommitConflictError,
    commit_question_import_batch,
)


@pytest.mark.parametrize(
    ("scenario", "first_texts", "second_texts"),
    [
        ("same-batch", ("Shared question",), ("Shared question",)),
        ("identical-batches", ("Shared question",), ("Shared question",)),
        (
            "overlapping-batches",
            ("Shared question", "First only"),
            ("Second only", "Shared question"),
        ),
        ("disjoint-batches", ("First only",), ("Second only",)),
    ],
    ids=["same-batch", "identical-batches", "overlapping-batches", "disjoint-batches"],
)
def test_concurrent_import_confirmation(
    isolated_engine, scenario, first_texts, second_texts
):
    db = isolated_engine
    with Session(db) as session:
        first_actor = create_user(session, role=UserRole.CONTRIBUTOR)
        second_actor = create_user(session, role=UserRole.CONTRIBUTOR)
        certification, category = seed_catalog(session)

        def make_batch(actor, question_texts):
            return create_ready_batch(
                session,
                uploader=actor,
                certification=certification,
                category=category,
                rows=[
                    normalized_mc(
                        certification=certification,
                        category=category,
                        question_text=value,
                    )
                    for value in question_texts
                ],
            )

        first_batch = make_batch(first_actor, first_texts)
        first_batch_id = first_batch.id
        first_actor_id = first_actor.id
        if scenario == "same-batch":
            second_batch_id = first_batch_id
            second_actor_id = first_actor_id
        else:
            second_batch_id = make_batch(second_actor, second_texts).id
            second_actor_id = second_actor.id

    first_flushed = Event()
    second_connected = Event()
    release_first = Event()
    pids = {}

    def pause_before_commit(session):
        session.flush()
        first_flushed.set()
        assert release_first.wait(25), "First import transaction was not released"

    def confirm(label, batch_id, actor_id):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            actor = session.get(User, actor_id)
            assert actor is not None
            if label == "first":
                event.listen(session, "before_commit", pause_before_commit, once=True)
            else:
                second_connected.set()
            try:
                result = commit_question_import_batch(
                    session, batch_id=batch_id, actor=actor
                )
            except QuestionImportCommitConflictError:
                session.rollback()
                return "conflict", ()
            outcome = "repeated" if result.already_imported else "committed"
            return outcome, result.created_question_ids

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(confirm, "first", first_batch_id, first_actor_id)
        blocked = False
        try:
            assert first_flushed.wait(10), "First import never reached commit"
            with Session(db) as observer:
                assert observer.exec(select(Question)).all() == []
                batch = observer.get(QuestionImportBatch, first_batch_id)
                assert batch is not None and batch.status == "ready"

            second = workers.submit(confirm, "second", second_batch_id, second_actor_id)
            assert second_connected.wait(10), "Second import never connected"
            assert pids["first"] != pids["second"]
            if scenario == "disjoint-batches":
                # Unrelated fingerprints must not wait on the first import.
                assert second.result(timeout=10)[0] == "committed"
            else:
                # Observe lock contention on the fixed path, or completion of
                # the second import while the first remains uncommitted.
                deadline = monotonic() + 10
                with db.connect() as observer:
                    while not second.done():
                        blocked = observer.execute(
                            text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                            {"first": pids["first"], "second": pids["second"]},
                        ).scalar_one()
                        if blocked:
                            break
                        assert monotonic() < deadline, (
                            "No observable concurrency overlap"
                        )
                        release_first.wait(0.02)
        finally:
            release_first.set()
        first_outcome, first_ids = first.result(timeout=30)
        second_outcome, second_ids = second.result(timeout=30)

    assert first_outcome == "committed"
    assert len(first_ids) == len(first_texts)
    expected_outcome = {
        "same-batch": "repeated",
        "identical-batches": "conflict",
        "overlapping-batches": "conflict",
        "disjoint-batches": "committed",
    }[scenario]
    expected_texts = list(first_texts)
    if scenario == "disjoint-batches":
        expected_texts.extend(second_texts)

    with Session(db) as session:
        versions = session.exec(select(QuestionVersion)).all()
        questions = session.exec(select(Question)).all()
        assert (
            second_outcome,
            Counter(version.question_text for version in versions),
        ) == (expected_outcome, Counter(expected_texts))
        assert len(questions) == len(expected_texts)
        assert all(
            (v.version_number, v.review_status, v.publication_status)
            == (1, "pending", "draft")
            for v in versions
        )
        assert len(session.exec(select(AnswerOption)).all()) == 2 * len(expected_texts)

        if scenario == "same-batch":
            assert blocked
            assert second_ids == first_ids
        elif expected_outcome == "conflict":
            assert second_ids == ()
        else:
            assert set(first_ids).isdisjoint(second_ids)

        for batch_id, expected_ids in (
            (first_batch_id, first_ids),
            (second_batch_id, second_ids),
        ):
            batch = session.get(QuestionImportBatch, batch_id)
            assert batch is not None
            rows = session.exec(
                select(QuestionImportRow)
                .where(QuestionImportRow.batch_id == batch_id)
                .order_by(QuestionImportRow.row_number)
            ).all()
            assert batch.imported_rows == len(expected_ids)
            if expected_ids:
                assert batch.status == "imported"
                assert tuple(row.created_question_id for row in rows) == expected_ids
                assert all(row.status == "imported" for row in rows)
                for row in rows:
                    version = session.get(
                        QuestionVersion, row.created_question_version_id
                    )
                    assert version is not None
                    assert version.question_id == row.created_question_id
            else:
                assert batch.status == "ready"
                assert all(
                    row.status == "valid"
                    and row.created_question_id is None
                    and row.created_question_version_id is None
                    for row in rows
                )
