"""Compare an observed question revision with the version held under its lock."""

from datetime import datetime

from pydantic import TypeAdapter

from app.models.question_version import QuestionVersion


def question_revision_matches(
    version: QuestionVersion, observed_revision: str | None
) -> bool:
    # Headerless legacy API callers retain their existing transition contract.
    if observed_revision is None:
        return True
    current_revision = "|".join(
        (
            str(version.id),
            TypeAdapter(datetime).dump_python(version.submitted_at, mode="json"),
            version.review_status,
            version.publication_status,
        )
    )
    return observed_revision == current_revision
