"""Journal contracts cannot accidentally serialize answers or inconsistent state."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.journal import (
    SavedQuestionOut,
    SavedQuestionPageOut,
    SavedQuestionStateOut,
)


def test_unsaved_state_has_no_stale_identifier():
    assert SavedQuestionStateOut(saved=False).model_dump() == {
        "saved": False,
        "entry_id": None,
        "saved_at": None,
    }


def test_saved_state_preserves_original_identifier_and_time():
    entry_id, saved_at = uuid4(), datetime.now(UTC)
    state = SavedQuestionStateOut(saved=True, entry_id=entry_id, saved_at=saved_at)
    assert state.entry_id == entry_id
    assert state.saved_at == saved_at


@pytest.mark.parametrize(
    "payload",
    [
        {"saved": True},
        {"saved": True, "entry_id": uuid4()},
        {"saved": True, "saved_at": datetime.now(UTC)},
        {"saved": False, "entry_id": uuid4()},
        {"saved": False, "saved_at": datetime.now(UTC)},
    ],
)
def test_inconsistent_saved_states_are_rejected(payload):
    with pytest.raises(ValidationError):
        SavedQuestionStateOut(**payload)


@pytest.mark.parametrize("limit,offset", [(0, 0), (101, 0), (20, -1)])
def test_invalid_pagination_is_rejected(limit, offset):
    with pytest.raises(ValidationError):
        SavedQuestionPageOut(total=0, limit=limit, offset=offset)


def test_preview_contract_contains_no_answer_fields():
    item = SavedQuestionOut(
        id=uuid4(),
        attempt_id=uuid4(),
        question_version_id=uuid4(),
        position=1,
        question_count=1,
        preview="Original question",
        question_type="essay",
        source_exam_name="Practice exam",
        certification_name="CS-100",
        submitted_at=datetime.now(UTC),
        saved_at=datetime.now(UTC),
        status="pending_manual_grading",
        explanation="DO NOT EXPOSE",
        correct_option_ids=[uuid4()],
        submitted_response={"text_response": "DO NOT EXPOSE"},
    )
    assert "DO NOT EXPOSE" not in item.model_dump_json()
    assert (
        not {
            "explanation",
            "correct_option_ids",
            "submitted_response",
            "user_id",
        }
        & item.model_dump().keys()
    )


def test_empty_page_is_a_valid_success_not_an_error():
    page = SavedQuestionPageOut(total=0, limit=20, offset=0)
    assert page.items == []
    assert page.total == 0
