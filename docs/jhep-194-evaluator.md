# JHEP-220 — Isolated provisional short-answer evaluator

## JHEP-219 measured feasibility

Development synthetic run, December 1, 2026 (24 cases, 4 topics): 24/24 exact
criterion agreement, 24/24 within one point, 0 errors, 0 adversarial scoring
failures across 4 cases. Median latency 6.91 seconds. Successful usage: 4,152
input and 1,029 output tokens; estimated successful request cost $0.000930.
These are user-reported terminal results, not a production accuracy guarantee.
The selected candidate is GPT-6 Luna. Expanded evaluation and privacy approval
remain release gates.

## Checkpoint 2 boundary

`app.services.ai_grading.evaluator.ShortAnswerEvaluator` accepts trusted server
records only. It validates the submitted response, pinned question version,
approved short-answer type, model answer, and canonical rubric criteria. Criteria
are ordered by position; the model returns a whole-number point per criterion.
The backend rejects out-of-range, non-integer, missing, or extra values and sums
validated points. No AI result modifies final grades. There are no routes,
queries, database writes, application startup changes or frontend changes.

`ProviderConfig` defaults to disabled. `ProviderConfig.from_env()` reads
`AI_SHORT_ANSWER_ENABLED` (only `true` opts in) and `OPENAI_API_KEY` from the
backend process environment, never from frontend configuration. No environment
variables are read at import time. Do not set the enable flag yet.
Do not call the service in production yet. The HTTP adapter targets only the
fixed Responses API URL, with no tools, storage, redirects, or retries. Errors
are fixed codes suitable for future manual-review fallback, not raw HTTP bodies.
The 15-second HTTPX timeout is per I/O phase, not an absolute wall-clock deadline.
The worker integration must enforce an overall deadline. The 6,000-byte input
JSON limit and 350 output-token limit are conservative preliminary bounds;
6,000 bytes is not equivalent to 2,000 tokens. Exact token accounting or a safe
upper bound for all billed input, atomic spending reservation, provider rate
limits and concurrency controls must be implemented before live app integration.

Input screening rejects obvious email, phone, SSN, secret-like values and unsafe
control characters. It cannot guarantee detection of personal information,
prompt injection or confidential question-bank content. Client approval for
processing both learner and rubric data is required. Image-dependent questions
must be excluded in the future record-loading integration. No actual learner
records are used in these tests. Model feedback must be rendered as plain text,
never as HTML or Markdown, and only after the existing server disclosure gate.

The future orchestration must load authorized records, verify attempt ownership
and the exact pinned rubric (including completeness), atomically claim work,
handle missing/duplicate keys, preserve submitted responses, enforce global and
per-user limits, and suppress stale results after human review. A model
abstention or unsafe output means manual review, not zero credit. This module
alone does not enforce authorization, spending limits, or deferred disclosure.

## Offline gates

From `backend/`:

```bash
python -m ruff check app/services/ai_grading tests/test_short_answer_ai_evaluator.py
python -m ruff format --check app/services/ai_grading tests/test_short_answer_ai_evaluator.py
python -m pytest -q tests/test_short_answer_ai_evaluator.py
python -m pytest -q
```

All new tests use `httpx.MockTransport`; no paid API calls are made.
