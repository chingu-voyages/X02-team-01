# JHEP-222 — Part A: durable, isolated AI worker

**Default: off.** This checkpoint does not add API routes, UI, startup hooks,
Render changes, or network calls to submission handlers. Part B will add
permission-gated feedback reads; neither part changes final grading.

## Processing boundary

A separately started Python process polls committed `exam_responses` joined to
its attempt, pinned question and approved version. Only `short_answer`,
`is_submitted = true`, with a question submission timestamp at or after an
explicit UTC activation watermark qualify. Immediate mode can process a locked
question; deferred mode waits until the attempt is submitted. Drafts, essays,
objective questions, already manually graded responses, and old submissions
are not selected. The existing submission behavior intentionally remains
unchanged: unsubmitted drafts do not become AI candidates at final submission.

The worker assembles data from the trusted database, applies the checkpoint 2
input gate, then commits an evaluation claim and spending reservation together
before making one provider call. A database-scoped session advisory lock
serializes cooperative workers. It is held on a dedicated physical connection,
not an open transaction during network I/O. The connection is detached from the
pool and closed after each tick, releasing the lock. The next worker marks
interrupted processing rows unavailable; it does not repeat a paid call.
A DB connection loss may release the lock early, but the committed ledger and
claim prevent redispatch of the same response. No provider retries are allowed.

The new ledger deliberately survives deletion of the source response so a
request's reservation cannot be reclaimed by deleting exam history. It stores
internal attempt/version/learner IDs, timestamp and conservative reserved cost,
not raw questions, learner text, API keys or raw provider output. Access and
retention of this internal ledger require stakeholder approval. Zero-cost rows
record terminal skips to avoid repeatedly scanning unsuitable responses.

## Spending policy

- $5 per UTC calendar month; 1,000 requests per UTC day globally, 100 per learner.
- 10 requests in a rolling minute; at most one cooperative worker dispatch at a time.
- Reserve 1,175 micro-USD ($0.001175) per dispatched request, based on a 10,000
  input-token allowance and 350 output tokens at the evaluated Luna prices.
- Count serialized payload bytes plus 1,024 bytes of margin; oversized requests
  are skipped before dispatch. This is deliberately conservative, but not a
  provider-certified tokenizer or a guarantee about future billing. A result
  reporting excess input usage is rejected. The provider's own enforced spend
  limit remains essential. Revisit pricing and token bounds before activation.
- Do not refund reservations for successes, failures or crashes in this MVP.
  This permits at most 4,255 dispatches per month under the reservation policy,
  even if actual API spend is much lower. Minute limits delay; daily/monthly
  limits skip to manual review. No dispatch in the final two minutes of a month.
- Keep all application workers in one shared database. Separate environments
  need separate API projects/keys; the $5 provider limit is an extra layer.

## Operation

Do not enable the worker or send real data until Part B, full QA, privacy and
PO approval are complete. No new dependency: use existing HTTPX and SQLModel.

From `backend`, verify default-off behavior:

```bash
python -m scripts.run_short_answer_ai_worker
AI_SHORT_ANSWER_ENABLED=false python -m scripts.run_short_answer_ai_worker --run --once
```

When approved, a dedicated development process can run with server-only
`OPENAI_API_KEY`, `AI_SHORT_ANSWER_ENABLED=true` and
`AI_SHORT_ANSWER_START_AT=<explicit UTC timestamp of approved activation>`.
Run `python -m scripts.run_short_answer_ai_worker --run` in that environment.
Do not pass the key as a command argument or put it in frontend configuration.
`--once` runs at most one eligible evaluation. The activation timestamp is
stable across restarts and prevents accidental historical backfill. Stop the
worker to disable dispatch immediately for future requests; changing a hosted
environment variable requires a process restart. In-flight requests may finish.

A dedicated Render worker may have a separate hosting cost. Deployment topology
is not selected here; local validation is sufficient for this checkpoint. The
API and manual grading work normally when the worker is stopped or unavailable.

## Verification

Run Ruff, the pure limits tests, migration-graph tests, and the opt-in PostgreSQL
worker tests. These use a disposable local schema, mock HTTP transport and an
independent DB connection to verify the committed reservation before network I/O
and the second-worker lock. No API key is required. Do not use a remote DB.
