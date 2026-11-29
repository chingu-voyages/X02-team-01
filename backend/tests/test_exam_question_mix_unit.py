"""JHEP-225: cheap pure/schema checks, including strict and legacy semantics."""

from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.exam_question_mix import configured_question_mix, mix_shortages
from app.schemas.admin_practice_exam import PracticeExamCreate


@pytest.mark.parametrize(
    "total,short,essay,mc",
    [(10, 0, 0, 10), (10, 3, 2, 5), (1, 1, 0, 0), (1, 0, 1, 0), (100, 50, 50, 0)],
)
def test_exact_mix(total, short, essay, mc):
    assert configured_question_mix(total, short, essay) == {
        "multiple_choice": mc,
        "short_answer": short,
        "essay": essay,
    }


@pytest.mark.parametrize("total", [None, 1, 100])
def test_legacy_is_not_multiple_choice_only(total):
    assert configured_question_mix(total, None, None) is None


@pytest.mark.parametrize(
    "total,short,essay",
    [
        (5, None, 0),
        (5, 0, None),
        (None, 0, 0),
        (0, 0, 0),
        (101, 0, 0),
        (5, -1, 0),
        (5, 0, -1),
        (5, 3, 3),
        (5, True, 0),
        (5, 0, False),
        (5, 1.5, 0),
        (5, "1", 0),
        (True, 0, 0),
    ],
)
def test_invalid_mix_is_rejected(total, short, essay):
    with pytest.raises(ValueError):
        configured_question_mix(total, short, essay)


def payload(**values):
    return {
        "name": "Question mix test",
        "certification_id": uuid4(),
        "category_id": uuid4(),
        "question_count": 5,
        **values,
    }


@pytest.mark.parametrize("value", [-1, 1.5, "2", True, 101])
@pytest.mark.parametrize("field", ["short_answer_count", "essay_count"])
def test_api_does_not_coerce_invalid_type_counts(field, value):
    data = payload(short_answer_count=0, essay_count=0)
    data[field] = value
    with pytest.raises(ValidationError):
        PracticeExamCreate(**data)


@pytest.mark.parametrize(
    "values",
    [
        {"short_answer_count": 0},
        {"essay_count": 0},
        {"short_answer_count": None},
        {"short_answer_count": 3, "essay_count": 3},
        {"short_answer_count": 0, "essay_count": 0, "question_count": None},
    ],
)
def test_schema_rejects_partial_or_overallocated_mix(values):
    with pytest.raises(ValidationError):
        PracticeExamCreate(**payload(**values))


def test_omitted_mix_is_distinct_from_explicit_null_and_zero():
    legacy = PracticeExamCreate(**payload())
    assert "short_answer_count" not in legacy.model_fields_set
    explicit = PracticeExamCreate(**payload(short_answer_count=None, essay_count=None))
    assert "short_answer_count" in explicit.model_fields_set
    zero = PracticeExamCreate(**payload(short_answer_count=0, essay_count=0))
    assert zero.short_answer_count == zero.essay_count == 0


def test_shortage_names_type_and_remedy():
    messages = mix_shortages(
        {"multiple_choice": 3, "short_answer": 2, "essay": 1},
        {"multiple_choice": 9, "short_answer": 1, "essay": 1},
    )
    assert len(messages) == 1
    assert "short-answer" in messages[0] and "Add 1" in messages[0]
