# JHEP-221 — Provisional AI persistence (checkpoint 3)

The AI evaluator is still not connected to any API route, exam submission,
background worker, or final grade. No provider call is performed by these
persistence helpers. No existing response or grade is backfilled.

## Storage boundary

`short_answer_ai_evaluations` has one row per `(attempt_id, question_version_id)`.
The composite foreign key matches the existing unique `exam_responses` key.
Submitted responses are locked by the existing workflow; the pinned question
version is also the rubric version. A rubric snapshot stores criterion positions
and maximum points; an internal SHA-256 digest binds the exact canonical input
without copying answer text, model answer, or criterion names. Do not expose
that digest, claim tokens, provider metadata, or raw storage rows in learner APIs.

The record stores a provisional score, criterion points, feedback, model and
prompt identifiers, token counts, and timestamps. Final manual grades and
reviewer provenance continue to live in the existing grade/history tables.
A deletion of the source response cascades to its AI evidence; no new route
is allowed to delete responses or evaluations. Final grade writes remain
exclusive to the existing manual grading workflow.

## Transactions and next checkpoint

- `reserve_evaluation`: validates server-loaded records and inserts pending
  work with `ON CONFLICT DO NOTHING` (no replacement of historical results).
- `claim_evaluation`: atomically transitions pending to processing once.
- `complete_evaluation`: only accepts a matching active claim and exact input
  digest, revalidates points and feedback, and computes the provisional total.
- `mark_unavailable`: terminal fallback, with no score or raw provider error.

All helpers use the caller's transaction, never commit, and are private to the
backend. They are not authorization boundaries. Checkpoint 4 must enforce
attempt ownership, load the correct records, reserve budget and rate capacity
in the same transaction as the claim, and commit before dispatch. Do not
automatically repeat a stale claim: an uncertain provider request may have
already incurred cost. A recovery path must mark it unavailable, and retain
any necessary budget reservation. Terminal rows must never be overwritten.
If input becomes unsuitable or a rubric is missing, use manual review.
Reviewer/learner response projections and visibility are deferred to the
integration/UI checkpoints; they must not serialize private metadata.

## Migration and tests

Revision `c194221a0e01` extends `d111b2c3e4f5`, the current dev audit head.
Merge current dev before applying; if other migrations land, reconcile the
Alembic graph before deployment. Upgrade only adds one table and index.
Disable AI to roll back behavior; downgrade intentionally refuses to drop
provisional evidence. Restore a verified backup under an approved plan if
schema rollback is necessary.

From backend, run Ruff, `pytest -q tests/test_short_answer_ai_persistence.py`,
and the entire backend suite. Use `RUN_DB_INTEGRATION=1` with a disposable local
PostgreSQL instance for the migration and persistence tests. The tests create
an isolated schema in a transaction and roll it back. The PostgreSQL tests
exercise actual migration DDL against a minimal parent schema, not a full
production database. True multi-connection concurrency, actual app workflow,
authorization, disclosure, and budget tests remain for checkpoint 4/6.
