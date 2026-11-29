"""JHEP-225: framework-independent validation of an exact exam question mix."""

QUESTION_TYPES = ("multiple_choice", "short_answer", "essay")
TYPE_LABELS = {
    "multiple_choice": "multiple-choice",
    "short_answer": "short-answer",
    "essay": "essay",
}


def configured_question_mix(
    total: int | None,
    short_answers: int | None,
    essays: int | None,
) -> dict[str, int] | None:
    """Both NULL means legacy automatic selection; zero means exclude a type.

    Keep this distinction through database, API and UI. Do not coerce missing,
    boolean, string or fractional values into a valid custom configuration.
    """
    if short_answers is None and essays is None:
        return None
    if short_answers is None or essays is None:
        raise ValueError("Supply both short-answer and essay counts, or neither.")
    if isinstance(total, bool) or not isinstance(total, int) or not 1 <= total <= 100:
        raise ValueError(
            "Set a total question count from 1 to 100 before choosing a mix."
        )
    if any(
        isinstance(value, bool) or not isinstance(value, int) or value < 0
        for value in (short_answers, essays)
    ):
        raise ValueError("Question-type counts must be non-negative whole numbers.")
    if short_answers + essays > total:
        raise ValueError(
            "Short answers and essays together cannot exceed the total questions."
        )
    return {
        "multiple_choice": total - short_answers - essays,
        "short_answer": short_answers,
        "essay": essays,
    }


def mix_shortages(required: dict[str, int], available: dict[str, int]) -> list[str]:
    """Actionable messages shared by publication readiness and attempt creation."""
    return [
        f"Need {required[kind]} {TYPE_LABELS[kind]} questions; "
        f"only {available.get(kind, 0)} eligible. "
        f"Add {required[kind] - available.get(kind, 0)} or reduce the count."
        for kind in QUESTION_TYPES
        if required[kind] > available.get(kind, 0)
    ]
