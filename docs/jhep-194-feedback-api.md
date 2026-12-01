# JHEP-222 — Read-only provisional feedback API (checkpoint 4B)

This checkpoint adds read-only learner/reviewer routes, not new submission or
provider-call routes. The independent worker from 4A is the only dispatcher.
The existing authoritative grade, attempt history, grading and submission APIs
remain unchanged. No schema migration or API key is needed for this checkpoint.

## API contracts

Both routes require full authenticated sessions and send `Cache-Control:
private, no-store` on successful responses.

- `GET /api/v1/exams/{attempt_id}/responses/{question_id}/ai-feedback`:
  only the attempt owner. `question_id` accepts an attempt-question ID or a
  pinned question-version ID, matching the existing exam route resolver.
  Staff taking exams are still subject to ownership checks.
- `GET /api/v1/admin/grading/responses/{attempt_id}/{question_version_id}/ai-feedback`:
  administrator or contributor with the existing short-answer grading
  permission; current roles, MFA, session revocation and permission checks
  are reused. A contributor without short-answer permission receives 403.
  The project currently authorizes reviewers by response type, not by an
  additional assignment model; this checkpoint adds no new privileges.

For learner routes, foreign attempts, missing attempts and unpinned question
IDs return the same 404. Non-short-answer types return 404. Both routes hide
AI data until the existing `feedback_permitted` gate allows disclosure. The
read service checks this gate before querying the response, evaluation or key.

Non-ready payloads contain only `state` and `label`. The possible states are:

| State | Meaning |
| --- | --- |
| `deferred` | Exam feedback is not yet permitted. Do not poll until final submission. |
| `not_submitted` | No committed submitted answer. |
| `pending` | Recent submitted response eligible for discovery, not a guarantee of a running worker. |
| `processing` | Claimed evaluation. A claim older than two minutes displays unavailable. |
| `ready` | Validated provisional feedback. |
| `unavailable` | Feature disabled for new work, historical, skipped, invalid, failed, or not eligible. |

Example permitted learner response:

```json
{
  "state": "ready",
  "label": "AI-Assisted · Provisional",
  "provisional_score": 1,
  "max_points": 2,
  "strengths": "Identifies transit protection.",
  "improvements": "Mention confidentiality."
}
```

Reviewers receive the same fields plus `criteria`, for example
`[{"position": 1, "awarded_points": 1, "max_points": 2}]`. The existing
manual-grading detail provides criterion names and the final human grade.
The existing `provisional_ai_feedback` placeholder remains unchanged;
checkpoint 5 will fetch this new route instead of interpreting that placeholder.

Neither endpoint exposes expected answers, rubric names/snapshots, raw provider
output, model metadata, token counts, ledger data, internal claim tokens, input
digests or final grade fields. Ready results are checked against the current
pinned input digest and rubric snapshot, and feedback and scores are revalidated.
The generated text can contain relevant answer concepts when release is allowed;
render it as plain text, never HTML/Markdown. No claim of perfect PII screening
or prompt injection prevention is made.

## Configuration and UI integration

The web service reads the same `AI_SHORT_ANSWER_ENABLED` and UTC
`AI_SHORT_ANSWER_START_AT` as the worker for pending state; it never needs
`OPENAI_API_KEY`. Existing permitted ready results remain visible when new
work is disabled. Invalid/missing configuration fails closed for new work.
Do not configure Render or enable real data processing until release approval.

The UI should request feedback only for submitted short answers. Poll only
pending/processing states with a bounded interval/backoff and stop on terminal
states, navigation, sign-out, or a fixed timeout. A missing worker can leave an
undiscovered response pending; a bounded UI polling window must fall back to
manual review, with no retries of provider calls. Existing final-human grades
must remain authoritative, including score summaries and pass/fail.
Do not cache results across users or attempts. Abort stale requests on navigation.

## Verification

Pure DTO tests and route/visibility tests are included. PostgreSQL API tests
reuse the worker's disposable schema fixture, real signed tokens and DB-backed
permissions; provider calls are mocked only when seeding an evaluation. GET
requests must never dispatch AI or change any final grading state. Run targeted,
full backend and PostgreSQL regression gates before committing. No live benchmark
or production activation is implied.
