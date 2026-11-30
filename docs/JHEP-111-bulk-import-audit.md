# JHEP-111 — Checkpoint 2B: bulk-import audit recording

## Scope and event semantics

The existing staged-import **commit** and **publish** endpoints now use the same
server-owned audit transaction boundary introduced in checkpoint 2A:

| API action | Audit action | Target | Successful outcome | Repeated/no-op outcome |
| --- | --- | --- | --- | --- |
| `POST /api/v1/admin/question-imports/{batch_id}/commit` | `question_import.committed` | `import_batch` ID | `completed` when draft questions were created | `unchanged` if the batch was already imported |
| `POST /api/v1/admin/question-imports/{batch_id}/publish` | `question_import.published` | `import_batch` ID | `completed` when at least one imported question was published | `unchanged` when all were already published |

One event is written **per HTTP batch action attempt**, not per workbook row.
A single bulk commit can create many questions, but is one user-initiated
operation. Its target is the existing import batch, whose detail page already
links to created question IDs. This preserves the AC1 "one record per action
attempt" rule while making bulk actions distinguishable from single-question
creation/publication. Do **not** invent per-question calls or double-count bulk
publication as separate approval and publication actions.

The authenticated actor is the actual caller. A Contributor may commit an
import within their existing scope; only Administrators can publish. Existing
ownership and role checks are untouched. Unauthenticated and unauthorized
attempts are recorded using the same fixed result codes as checkpoint 2A.

## Privacy and transactional policy

- The audit event persists only its ID, UTC time, action, actor ID, target type,
  import-batch ID, outcome and allowlisted result code. Never store row payloads,
  filenames, images, answer keys, email addresses, review notes or exceptions.
- Every success event is staged **in the same database transaction** as the
  bulk import commit/publication. Existing service-level `commit()` calls
  cannot durably commit the enclosing audited action transaction.
- A required audit-write failure **before commit** rolls back the entire
  business operation. If possible, a fixed-code `operation_failed` event is
  recorded after rollback; if that also fails, return `503 AUDIT_UNAVAILABLE`.
- An uncertain database commit is *not* reported as a definite failure. Return
  `503 AUDIT_OUTCOME_UNCERTAIN` and tell the caller to refresh the batch and
  audit log before attempting a retry. The event ID can be used for diagnosis.
- Existing bulk-import service validation and conflict messages remain unchanged
  when recording succeeds. The audit data never includes those messages.
- Uploading files, writing temporary R2 objects, revalidating, and cancelling
  an import remain **outside** these transaction wrappers: they can perform
  external side effects and require a separately designed audit/outbox policy.
- The rollback-on-required-audit-failure rule remains a **proposed policy** for
  local validation. Obtain Juan/PO approval before deploying it.

## Migration

`d111b2c3e4f5` extends two CHECK constraints on `audit_log_events` to add:

- `question_import.committed` and `question_import.published` action values;
- `import_batch` as the only valid target type for those two actions.

The migration preserves all existing rows and indexes and is based on the
JHEP-111 / latest dev merge revision `11c527d8e003`. It does not modify import,
question, account or image tables. Its downgrade is intentionally blocked to
avoid losing audit events after the new actions are recorded.

**Local only:** inspect `python -m alembic heads` before upgrading with
`POSTGRES_DB=jhep_111_local`. Do not modify `alembic_version` directly, stamp
revision IDs, reset the original development database, or run this against
Render. A new upstream head requires a proper Alembic merge revision.

## Verification and remaining work

`tests/test_audit_import_actions_api.py` exercises the live domain endpoints,
roles, ORM, idempotency, rollback, API filtering and failure handling on
isolated SQLite. `RUN_DB_INTEGRATION=1` repeats them in temporary PostgreSQL
schemas rolled back after tests. The contracts/migration tests also execute a
real PostgreSQL constraint upgrade in a temporary schema and preserve an
existing audit row.

Checkpoint 2A's existing role/question tests must remain green. A new viewer
should show readable action labels and the `import_batch` target, with a link
to the existing Import History detail, not to a non-existent question ID.

**Still open:** UX/UI production integration with responsive table/cards,
accessible filters, keyboard operation and Playwright E2E; manual QA and PO
approval; scope decision for grading permission changes and changes-requested;
any external asset/cancel/revalidate audit policies; final completeness audit.
