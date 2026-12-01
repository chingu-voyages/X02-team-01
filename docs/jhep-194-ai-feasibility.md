# JHEP-219 — Short-answer AI feasibility (checkpoint 1)

Status: candidate only. No production integration or approval implied.

## Scope and existing architecture

- `QuestionVersion.question_type == "short_answer"` only, and only a successfully
  submitted response. No essays, objective questions, draft answers or blank responses.
- Existing `ExamAttemptQuestion.question_version_id` pins the rubric. `RubricCriterion`
  belongs to that question version, with positive integer points. The current written
  grade path (`manual_grading_service.py`) remains the final authority.
- Reuse `feedback_permitted(attempt, stage)` and the existing ownership and reviewer
  permission checks. Do not reveal AI states or content early in deferred mode.
- This spike imports no app code, reads no application database or files, and has no UI.

## Candidate and estimated cost

Pricing checked December 1, 2026 (USD per million standard text tokens):

| Candidate | Input | Output | 100 evaluations | 1,000 | 10,000 |
| --- | ---: | ---: | ---: | ---: | ---: |
| OpenAI GPT-6 Luna | $0.10 | $0.50 | $0.0225 | $0.225 | $2.25 |
| Gemini 3.1 Flash-Lite (paid) | $0.25 | $1.50 | $0.0625 | $0.625 | $6.25 |

Assumption: 1,000 input and 250 total billed output tokens per evaluation. Hosting,
retries, taxes and additional billed tokens are not included. Gemini is a paper
comparison, not a tested alternative. Benchmark Luna first; compare an alternative
only if quality, latency, policy or availability is inadequate.

Sources:
- https://developers.openai.com/api/docs/models/gpt-6-luna
- https://developers.openai.com/api/docs/guides/your-data
- https://ai.google.dev/gemini-api/docs/pricing

## Proposed production limits (not implemented by this spike)

- Disabled by default; client authorization and privacy approval required.
- Separate client-owned development and production keys, never in Git or frontend.
- $5 monthly app-enforced cap, 1,000 global and 100 per-user daily evaluations;
  atomically reserve worst-case cost before every call and reconcile usage.
- 2,000 input tokens including instructions/schema, 350 output tokens, reasoning none.
- 15-second timeout target, at most one eligible retry (no retry on ambiguous timeout
  without a safe reconciliation strategy), three concurrent evaluations.
- No tools, web, conversation history, provider response storage or database access.
- Send only eligible question text, model answer, rubric, and screened response.
- Treat every response as untrusted, validate criterion points and render as plain text.
- Preserve original answers and manual-review eligibility on all failures. No AI grade
  may affect final results, reporting or pass/fail.
- `store: false` disables optional response storage, not all provider retention. Standard
  abuse-monitoring retention may apply; confirm data policy and client approval first.

## Run this checkpoint

From `backend/` with the existing development Python environment:

```bash
python -m pytest -q tests/test_short_answer_ai_benchmark.py
python -m scripts.benchmark_short_answer_ai
```

Optional paid test, only with a development API project and approved synthetic-only
usage. The key is read from `OPENAI_API_KEY` or a hidden prompt; never paste it into
chat or commit it. Check billing and model availability before the test.

```bash
python -m scripts.benchmark_short_answer_ai --live --limit 24
```

The script makes at most 24 sequential requests, with no automatic retries, and stops
at the first transport or validation error. It reports scores, escaped synthetic
feedback, latency, usage and estimated cost for successful calls. Failed requests
may also be billed. The live test does not enforce the proposed production dollar cap.

The 24 invented cases cover four topics with correct, partial, incorrect, paraphrased,
vague/nonsense and adversarial responses. The expected points are provisional human
benchmark labels, not actual grades; PO should review them and the generated feedback.
A 24-case spike is not sufficient to establish grading accuracy or security.

## Exit criteria

- Offline tests and repository lint/format checks pass.
- Live synthetic test completes; at least 85% exact criterion agreement, 95% within
  one point (a loose metric on this two-point rubric), no adversarial scoring failures.
- PO reviews the sample text for relevance, leaks, unsafe content, and rubric fairness.
- Record measured latency, token cost and results; verify account/model availability.
- Confirm client approval and data processing policy before real data is processed.
- Expand to a representative 100+ response benchmark in JHEP-224, including varied
  point ceilings, ambiguity, paraphrases and security tests.

Live benchmark results: not run. Stakeholder approval: pending.
