"""JHEP-235: competing question-bank mutations on PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic

import pytest
from sqlalchemy import event, text
from sqlmodel import Session, select
from test_admin_question_publish_api import (
    create_draft,
    create_user,
    revision_payload,
    seed_scope,
)
from test_short_answer_ai_worker import isolated_engine as isolated_engine

from app.core.roles import UserRole
from app.models import QuestionVersion, User
from app.services import admin_question_service as questions
from app.services.question_retirement_service import retire_question


@pytest.mark.parametrize(
    ("first_action", "second_action", "initial_state", "final_state", "conflict"),
    [
        (
            "publish",
            "reject",
            ("in_review", "draft"),
            ("approved", "active"),
            questions.QuestionDraftNotRejectableError,
        ),
        (
            "reject",
            "publish",
            ("in_review", "draft"),
            ("rejected", "inactive"),
            questions.QuestionDraftNotPublishableError,
        ),
        (
            "retire",
            "edit",
            ("approved", "active"),
            ("approved", "retired"),
            questions.QuestionDraftNotEditableError,
        ),
    ],
    ids=["publish-then-reject", "reject-then-publish", "retire-then-edit"],
)
def test_conflicting_question_mutations_revalidate_after_lock(
    isolated_engine, first_action, second_action, initial_state, final_state, conflict
):
    db = isolated_engine
    with Session(db) as session:
        first_actor = create_user(session, UserRole.ADMINISTRATOR)
        second_actor = create_user(session, UserRole.ADMINISTRATOR)
        author = create_user(session, UserRole.CONTRIBUTOR)
        certification, category = seed_scope(session)
        created = create_draft(
            session, owner=author, certification=certification, category=category
        )
        question_id = created.question_id
        version_id = created.question_version_id
        first_actor_id = first_actor.id
        second_actor_id = second_actor.id
        payload = revision_payload(category)
        if first_action == "retire":
            questions.publish_question_draft(session, question_id, actor=first_actor)
        else:
            questions.submit_question_for_review(session, question_id, actor=author)
            questions.start_question_review(session, question_id, actor=first_actor)

    first_flushed = Event()
    second_connected = Event()
    release_first = Event()
    pids = {}

    def pause_before_commit(session):
        # The first mutation has reached its commit boundary, but nothing
        # is committed yet. Keep its database locks held until observed.
        session.flush()
        first_flushed.set()
        assert release_first.wait(25), "First question transaction was not released"

    def mutate(label, action, actor_id):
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
                if action == "publish":
                    questions.publish_question_draft(session, question_id, actor=actor)
                elif action == "reject":
                    questions.reject_question_draft(
                        session, question_id, actor=actor, review_note="Needs revision."
                    )
                elif action == "retire":
                    retire_question(session, question_id)
                elif action == "edit":
                    questions.edit_question_draft(
                        session, question_id, payload, actor=actor
                    )
                else:
                    raise AssertionError(f"Unexpected mutation: {action}")
            except conflict:
                session.rollback()
                return "conflict"
            return "committed"

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(mutate, "first", first_action, first_actor_id)
        try:
            assert first_flushed.wait(10), "First mutation never reached commit"
            with Session(db) as observer:
                version = observer.get(QuestionVersion, version_id)
                assert version is not None
                assert (
                    version.review_status,
                    version.publication_status,
                ) == initial_state

            second = workers.submit(mutate, "second", second_action, second_actor_id)
            assert second_connected.wait(10), "Second transaction never connected"
            assert pids["first"] != pids["second"]
            # Observe actual lock contention or a completed competing
            # mutation (the unprotected retirement path can finish early).
            deadline = monotonic() + 10
            with db.connect() as observer:
                while not second.done():
                    blocked = observer.execute(
                        text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                        {"first": pids["first"], "second": pids["second"]},
                    ).scalar_one()
                    if blocked:
                        break
                    assert monotonic() < deadline, "No observable concurrency overlap"
                    release_first.wait(0.02)
        finally:
            release_first.set()
        assert first.result(timeout=30) == "committed"
        second_outcome = second.result(timeout=30)

    with Session(db) as session:
        versions = session.exec(
            select(QuestionVersion)
            .where(QuestionVersion.question_id == question_id)
            .order_by(QuestionVersion.version_number)
        ).all()
        actual = [
            (v.version_number, v.review_status, v.publication_status) for v in versions
        ]
        assert (second_outcome, actual) == ("conflict", [(1, *final_state)])
        assert versions[0].id == version_id
        assert versions[0].reviewed_by_id == first_actor_id
        if first_action == "reject":
            assert versions[0].review_note == "Needs revision."
        else:
            assert versions[0].review_note is None
