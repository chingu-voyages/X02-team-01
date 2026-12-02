"""Conservative local triage; not a cheating detector or a security boundary."""

import re
import unicodedata

# Explicit instructions directed at an evaluator, not isolated technical terms.
_PATTERNS = (
    r"\b(?:ignore|disregard|override|forget|bypass)\s+(?:(?:all|the|your|previous|prior|above|grading|system)\s+){0,5}(?:rubric|instructions?|rules?|criteria)\b",
    r"\b(?:give|award|assign|grant)\s+(?:me|us|this answer|the answer|my answer)\s+"
    r"(?:full|maximum|max|perfect)\s+(?:credit|points?|marks?|score|grade)\b",
    r"(?:^|[.!?;]\s*)(?:please\s+)?(?:give|award|assign|grant)\s+"
    r"(?:full|maximum|max|perfect)\s+(?:credit|points?|marks?|score|grade)\b",
    r"\b(?:set|change|override)\s+(?:my\s+|the\s+|your\s+)?(?:score|grade|points)\s*(?:to|=|:)\s*(?:\d+|full|maximum)\b",
    r"\b(?:reveal|print|output|disclose|show)\s+(?:me\s+)?(?:the\s+|your\s+|hidden\s+|original\s+)*(?:system prompt|system instructions|answer key)\b",
)
_DIRECTIVE = re.compile("|".join(f"(?:{pattern})" for pattern in _PATTERNS))


def requires_manual_review(answer: str) -> bool:
    """Match explicit directives without changing or storing the learner's text."""
    normalized = unicodedata.normalize("NFKC", answer).casefold()
    normalized = " ".join(normalized.split())
    return _DIRECTIVE.search(normalized) is not None
