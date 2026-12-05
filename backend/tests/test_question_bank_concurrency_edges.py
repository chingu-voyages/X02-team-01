"""JHEP-235: question-level serialization, historical data and recovery."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic
from unittest.mock import Mock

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
from app.models import AnswerOption, QuestionImage, QuestionVersion, User
from app.services import admin_question_image_service as media
from app.services import admin_question_service as questions
from app.services.question_image_validation import ValidatedQuestionImage
from app.services.question_retirement_service import retire_question


class InjectedQuestionError(RuntimeError):
    """Fail before commit, after pending writes have been flushed."""


def _seed(db, *, active=False):
    with Session(db) as session:
        actor = create_user(session, UserRole.ADMINISTRATOR)
        certification, category = seed_scope(session)
        created = create_draft(
            session, owner=actor, certification=certification, category=category
        )
        if active:
            questions.publish_question_draft(session, created.question_id, actor=actor)
        return (
            actor.id,
            created.question_id,
            created.question_version_id,
            revision_payload(category),
        )


def _actor(session, actor_id):
    actor = session.get(User, actor_id)
    assert actor is not None
    return actor


def _snapshot(session, question_id):
    versions = session.exec(
        select(QuestionVersion)
        .where(QuestionVersion.question_id == question_id)
        .order_by(QuestionVersion.version_number)
    ).all()
    return [
        (
            version.id,
            version.version_number,
            version.review_status,
            version.publication_status,
            version.question_text,
            tuple(
                (option.position, option.option_text, option.is_correct)
                for option in session.exec(
                    select(AnswerOption)
                    .where(AnswerOption.question_version_id == version.id)
                    .order_by(AnswerOption.position)
                ).all()
            ),
        )
        for version in versions
    ]


def _run_pair(db, first_action, second_action, *, independent=False, fail_first=False):
    first_flushed = Event()
    release_first = Event()
    second_connected = Event()
    pids = {}

    def pause_before_commit(session):
        session.flush()
        first_flushed.set()
        assert release_first.wait(25), "First question writer was not released"
        if fail_first:
            raise InjectedQuestionError("Injected failure after flush")

    def run(label, action):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '30s'"))
            pids[label] = session.execute(text("SELECT pg_backend_pid()")).scalar_one()
            if label == "first":
                event.listen(session, "before_commit", pause_before_commit, once=True)
            else:
                second_connected.set()
            return action(session)

    with ThreadPoolExecutor(max_workers=2) as workers:
        first = workers.submit(run, "first", first_action)
        try:
            assert first_flushed.wait(10), "First writer never reached commit"
            second = workers.submit(run, "second", second_action)
            assert second_connected.wait(10), "Second writer never connected"
            assert pids["first"] != pids["second"]
            if independent:
                second.result(timeout=10)
            else:
                deadline = monotonic() + 10
                with db.connect() as observer:
                    while True:
                        blocked = observer.execute(
                            text("SELECT :first = ANY(pg_blocking_pids(:second))"),
                            {"first": pids["first"], "second": pids["second"]},
                        ).scalar_one()
                        if blocked:
                            break
                        if second.done():
                            second.result()
                            pytest.fail("Competing writer bypassed question lock")
                        assert monotonic() < deadline, "No observable lock contention"
                        release_first.wait(0.02)
        finally:
            release_first.set()
        if fail_first:
            with pytest.raises(InjectedQuestionError, match="after flush"):
                first.result(timeout=30)
        else:
            first.result(timeout=30)
        second.result(timeout=30)


def _edit(session, actor_id, question_id, payload):
    return questions.edit_question_draft(
        session, question_id, payload, actor=_actor(session, actor_id)
    )


@pytest.mark.parametrize("active", [False, True], ids=["draft", "published"])
def test_simultaneous_edits_keep_one_complete_draft(isolated_engine, active):
    db = isolated_engine
    actor_id, question_id, version_id, payload = _seed(db, active=active)
    with Session(db) as session:
        original = _snapshot(session, question_id)
    second_payload = payload.model_copy(
        update={
            "question_text": "Second complete edit",
            "options": [
                option.model_copy(update={"option_text": f"Second {index}"})
                for index, option in enumerate(payload.options, start=1)
            ],
        }
    )
    _run_pair(
        db,
        lambda session: _edit(session, actor_id, question_id, payload),
        lambda session: _edit(session, actor_id, question_id, second_payload),
    )
    with Session(db) as session:
        versions = _snapshot(session, question_id)
    assert len(versions) == (2 if active else 1)
    if active:
        assert versions[0] == original[0]
    else:
        assert versions[0][0] == version_id
    assert versions[-1][1:5] == (
        2 if active else 1,
        "pending",
        "draft",
        second_payload.question_text,
    )
    assert versions[-1][5] == tuple(
        (index, option.option_text, option.is_correct)
        for index, option in enumerate(second_payload.options, start=1)
    )


def test_simultaneous_image_adds_create_only_one_revision(isolated_engine):
    db = isolated_engine
    actor_id, question_id, _, _ = _seed(db, active=True)
    with Session(db) as session:
        original = _snapshot(session, question_id)
    storage = Mock()
    image = ValidatedQuestionImage(
        content=b"fixture",
        media_type="image/png",
        extension="png",
        width=1,
        height=1,
        alt_text="Test diagram",
    )

    def add(session):
        return media.add_question_image(
            session,
            question_id=question_id,
            image=image,
            actor=_actor(session, actor_id),
            storage=storage,
        )

    def competing_add(session):
        with pytest.raises(media.QuestionImageLimitError):
            add(session)

    _run_pair(db, add, competing_add)
    with Session(db) as session:
        versions = _snapshot(session, question_id)
        assert len(versions) == 2
        assert versions[0] == original[0]
        assert versions[1][1:4] == (2, "pending", "draft")
        assert versions[1][4:] == original[0][4:]
        images = session.exec(
            select(QuestionImage).where(
                QuestionImage.question_version_id == versions[1][0]
            )
        ).all()
        assert len(images) == 1
        assert images[0].alt_text == image.alt_text
        assert images[0].storage_key == storage.upload.call_args.kwargs["key"]
    storage.upload.assert_called_once()
    storage.delete.assert_not_called()


def test_independent_questions_do_not_block_each_other(isolated_engine):
    db = isolated_engine
    actor_id, first_id, _, first_payload = _seed(db)
    second_actor_id, second_id, _, second_payload = _seed(db)
    _run_pair(
        db,
        lambda session: _edit(session, actor_id, first_id, first_payload),
        lambda session: _edit(session, second_actor_id, second_id, second_payload),
        independent=True,
    )
    with Session(db) as session:
        assert _snapshot(session, first_id)[0][4] == first_payload.question_text
        assert _snapshot(session, second_id)[0][4] == second_payload.question_text


def test_failed_revision_releases_lock_for_waiting_editor(isolated_engine):
    db = isolated_engine
    actor_id, question_id, _, payload = _seed(db, active=True)
    with Session(db) as session:
        original = _snapshot(session, question_id)
    retry_payload = payload.model_copy(update={"question_text": "Recovered edit"})
    _run_pair(
        db,
        lambda session: _edit(session, actor_id, question_id, payload),
        lambda session: _edit(session, actor_id, question_id, retry_payload),
        fail_first=True,
    )
    with Session(db) as session:
        versions = _snapshot(session, question_id)
    assert len(versions) == 2
    assert versions[0] == original[0]
    assert versions[1][1:5] == (2, "pending", "draft", retry_payload.question_text)
    assert versions[1][5] == tuple(
        (index, option.option_text, option.is_correct)
        for index, option in enumerate(retry_payload.options, start=1)
    )


@pytest.mark.parametrize("action", ["start", "changes", "reject"])
def test_retired_review_revision_cannot_reopen(isolated_engine, action):
    db = isolated_engine
    with Session(db) as session:
        actor = create_user(session, UserRole.ADMINISTRATOR)
        owner = create_user(session, UserRole.CONTRIBUTOR)
        certification, category = seed_scope(session)
        created = create_draft(
            session, owner=owner, certification=certification, category=category
        )
        question_id = created.question_id
        questions.submit_question_for_review(session, question_id, actor=owner)
        questions.start_question_review(session, question_id, actor=actor)
        questions.publish_question_draft(session, question_id, actor=actor)
        _edit(session, actor.id, question_id, revision_payload(category))
        questions.submit_question_for_review(session, question_id, actor=owner)
        if action != "start":
            questions.start_question_review(session, question_id, actor=actor)
        retire_question(session, question_id)
        retired = _snapshot(session, question_id)
        assert len(retired) == 2
        assert all(version[3] == "retired" for version in retired)
        if action == "start":
            with pytest.raises(questions.QuestionReviewTransitionError):
                questions.start_question_review(session, question_id, actor=actor)
        elif action == "changes":
            with pytest.raises(questions.QuestionReviewTransitionError):
                questions.request_question_changes(
                    session, question_id, actor=actor, review_note="Rework"
                )
        else:
            with pytest.raises(questions.QuestionDraftNotRejectableError):
                questions.reject_question_draft(
                    session, question_id, actor=actor, review_note="Reject"
                )
        session.rollback()
    with Session(db) as session:
        assert _snapshot(session, question_id) == retired


@pytest.mark.parametrize(
    ("initial", "first", "second", "expected_error", "final"),
    [
        (
            "draft",
            "submit",
            "submit",
            questions.QuestionReviewTransitionError,
            ("submitted", "draft"),
        ),
        (
            "draft",
            "submit",
            "edit",
            questions.QuestionDraftNotEditableError,
            ("submitted", "draft"),
        ),
        (
            "submitted",
            "start",
            "start",
            questions.QuestionReviewTransitionError,
            ("in_review", "draft"),
        ),
        (
            "in_review",
            "changes",
            "changes",
            questions.QuestionReviewTransitionError,
            ("pending", "draft"),
        ),
        (
            "in_review",
            "changes",
            "publish",
            questions.QuestionDraftNotPublishableError,
            ("pending", "draft"),
        ),
        (
            "in_review",
            "publish",
            "changes",
            questions.QuestionReviewTransitionError,
            ("approved", "active"),
        ),
        (
            "in_review",
            "changes",
            "reject",
            questions.QuestionDraftNotRejectableError,
            ("pending", "draft"),
        ),
        (
            "returned",
            "submit",
            "edit",
            questions.QuestionDraftNotEditableError,
            ("submitted", "draft"),
        ),
        (
            "returned",
            "submit",
            "publish",
            questions.QuestionDraftNotPublishableError,
            ("submitted", "draft"),
        ),
    ],
    ids=[
        "duplicate-submit",
        "submit-before-edit",
        "duplicate-start-review",
        "duplicate-request-changes",
        "changes-before-publish",
        "publish-before-changes",
        "changes-before-reject",
        "resubmit-before-edit",
        "resubmit-before-publish",
    ],
)
def test_review_workflow_waits_and_revalidates(
    isolated_engine, initial, first, second, expected_error, final
):
    """A waiting action must not overwrite the winning review transition."""
    db = isolated_engine
    with Session(db) as session:
        owner = create_user(session, UserRole.CONTRIBUTOR)
        reviewer = create_user(session, UserRole.ADMINISTRATOR)
        other = create_user(session, UserRole.ADMINISTRATOR)
        certification, category = seed_scope(session)
        created = create_draft(
            session, owner=owner, certification=certification, category=category
        )
        question_id = created.question_id
        version_id = created.question_version_id
        owner_id, reviewer_id, other_id = owner.id, reviewer.id, other.id
        payload = revision_payload(category)
        if initial != "draft":
            questions.submit_question_for_review(session, question_id, actor=owner)
        if initial in {"in_review", "returned"}:
            questions.start_question_review(session, question_id, actor=reviewer)
        if initial == "returned":
            questions.request_question_changes(
                session, question_id, actor=reviewer, review_note="Earlier feedback."
            )
        original = _snapshot(session, question_id)[0]

    def mutate(session, action, administrator_id, note):
        actor_id = owner_id if action in {"submit", "edit"} else administrator_id
        actor = _actor(session, actor_id)
        if action == "submit":
            return questions.submit_question_for_review(
                session, question_id, actor=actor
            )
        if action == "start":
            return questions.start_question_review(session, question_id, actor=actor)
        if action == "changes":
            return questions.request_question_changes(
                session, question_id, actor=actor, review_note=note
            )
        if action == "publish":
            return questions.publish_question_draft(session, question_id, actor=actor)
        if action == "reject":
            return questions.reject_question_draft(
                session, question_id, actor=actor, review_note=note
            )
        if action == "edit":
            return questions.edit_question_draft(
                session, question_id, payload, actor=actor
            )
        raise AssertionError(f"Unexpected action: {action}")

    def first_action(session):
        return mutate(session, first, reviewer_id, "Winning feedback.")

    def second_action(session):
        with pytest.raises(expected_error):
            mutate(session, second, other_id, "Losing feedback.")
        session.rollback()

    _run_pair(db, first_action, second_action)

    with Session(db) as session:
        versions = _snapshot(session, question_id)
        assert len(versions) == 1
        assert versions[0][:2] == original[:2]
        assert versions[0][2:4] == final
        # Content and answer options must not be overwritten by the loser.
        assert versions[0][4:] == original[4:]
        version = session.get(QuestionVersion, version_id)
        assert version is not None
        if first == "submit":
            assert version.submitted_by_id == owner_id
            assert version.reviewed_by_id is None
            assert version.reviewed_at is None
        else:
            assert version.reviewed_by_id == reviewer_id
            assert version.reviewed_at is not None
        assert version.review_note == (
            "Winning feedback." if first == "changes" else None
        )


def test_eight_concurrent_edits_preserve_published_revision(
    isolated_engine,
):
    from threading import Barrier

    db = isolated_engine

    actor_id, question_id, _, payload = _seed(db, active=True)

    with Session(db) as session:
        original = _snapshot(session, question_id)

    assert len(original) == 1

    payloads = [
        payload.model_copy(
            update={
                "question_text": f"Concurrent edit {index}",
                "options": [
                    option.model_copy(
                        update={"option_text": f"Edit {index} option {position}"}
                    )
                    for position, option in enumerate(payload.options, start=1)
                ],
            }
        )
        for index in range(8)
    ]

    barrier = Barrier(8, timeout=15)

    def edit(index):
        with Session(db) as session:
            session.execute(text("SET LOCAL statement_timeout = '20s'"))
            session.execute(text("SET LOCAL lock_timeout = '15s'"))

            barrier.wait()

            return _edit(
                session,
                actor_id,
                question_id,
                payloads[index],
            )

    with ThreadPoolExecutor(max_workers=8) as workers:
        outcomes = list(workers.map(edit, range(8)))

    assert len(outcomes) == 8

    with Session(db) as session:
        versions = _snapshot(session, question_id)

    assert len(versions) == 2

    # Published content must remain completely unchanged.
    assert versions[0] == original[0]

    draft = versions[1]

    assert draft[1:4] == (2, "pending", "draft")

    expected_content = {
        (
            item.question_text,
            tuple(
                (
                    position,
                    option.option_text,
                    option.is_correct,
                )
                for position, option in enumerate(item.options, start=1)
            ),
        )
        for item in payloads
    }

    # The final draft must contain one complete edit,
    # never a mixture of competing question texts and options.
    assert (draft[4], draft[5]) in expected_content

    assert db.pool.checkedout() == 0

    print(
        "\n8 concurrent question edits: "
        "1 unchanged published version, "
        "1 complete draft revision"
    )
