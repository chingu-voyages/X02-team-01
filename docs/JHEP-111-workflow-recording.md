# JHEP-111 — Checkpoint 2A: role and individual-question recording

## Delivery status

This increment builds on pushed commit `fb03dbf0d452ce2fbfd866139040990eed72e577`
on `feature/JHEP-111-admin-audit-log`. It adds automatic recording to the eight
HTTP actions below. It does not complete JHEP-111 and is not a deployment approval.
The original checkpoint-1 document describes the historical foundation delivery;
this document supersedes its "not wired" statement only for these eight actions.

**Checkpoint 2B remains required:** bulk-import creation/publication, their
partial/error/no-change semantics, and final event-list reconciliation. The existing
import services are NOT wrapped by this increment. They must retain their current
behavior until the separate transaction/side-effect review is complete.

**Checkpoint 3 remains required:** production viewer, navigation, actor labels,
responsive desktop table/mobile cards, filters, component tests, focused real-app
Playwright desktop/mobile/keyboard journeys, and manual accessibility/UX review.
The existing HTML prototype remains a prototype, not the live viewer.

No migration is added or rewritten. The head stays `c111a1d10e01`. Use the isolated
local `jhep_111_local` database established in checkpoint 1; do not stamp/reset the
original database that still carries the Answer Journal revision.

## Explicit event map

| Existing action | Audit action | Successful no-change handling |
| --- | --- | --- |
| PATCH `/admin/users/{user_id}/role` | `account.role_changed` | `unchanged` when role_before equals role_after |
| POST `/admin/questions` | `question.created` | Not applicable |
| PATCH `/admin/questions/{question_id}` | `question.edited` | Existing service behavior retained |
| POST `/admin/questions/{question_id}/submit` | `question.submitted` | Existing transition rules retained |
| POST `/admin/questions/{question_id}/start-review` | `question.review_started` | Existing transition rules retained |
| POST `/admin/questions/{question_id}/publish` | `question.published` | Existing transition rules retained |
| POST `/admin/questions/{question_id}/reject` | `question.rejected` | Rejection remains terminal/inactive |
| POST `/admin/questions/{question_id}/retire` | `question.retired` | `unchanged` when already retired |

Paths are beneath the existing API v1 prefix. The current publish action combines
approval and activation. It therefore emits ONE `question.published` event, not a
second fictitious approval attempt. `question.approved` remains reserved for a
separate action if one is actually introduced.

Contributor actions on their own questions are also recorded with the contributor's
real actor ID. The final viewer must say "Actor", not imply every row was an admin.
Request-changes and grading-permission actions still need an explicit scope/vocabulary
decision, as documented in checkpoint 1. They are not mislabelled as rejection or
Learner/Contributor role changes. Authentication, catalog, image storage, exam results,
manual grading, and direct maintenance/CLI calls are outside this increment's hook.

## Transaction and failure rules

The code implements the **proposed fail-closed rule for review**. There is still no
record in this delivery that Juan has approved it. Obtain that agreement before
merging/deploying the workflow change; do not mark AC4 or PO acceptance complete.

A custom route surrounds the existing authorization/validation pipeline. It captures
only a validated path UUID and an authenticated user ID. A synchronous endpoint
wrapper supplies an ordinary SQLModel Session joined to the request connection with
`join_transaction_mode="rollback_only"`. Existing service `commit()` calls flush
within the outer transaction but cannot commit it. After the existing endpoint has
built its ordinary result, the boundary writes one success audit row and performs
one outer commit. No domain service body or allowed transition is rewritten.

On refusal, validation failure, or a pre-commit operation error, roll back business
work before persisting the failure in a fresh transaction. Failed UUID parsing stores
null, not raw input. Unknown/unauthenticated actors are null; no JWT is decoded by the
audit code. A malformed JSON body can fail before authentication has run, so its
actor is deliberately unknown even if a token was supplied.

The same event ID is retained throughout one HTTP attempt. Repeated HTTP requests
are separate attempts, not automatically idempotent. Success/no-change requests,
failed transitions, not-found items, 401/403 refusals and 422 validation failures
are covered. Read-only audit queries do not recursively generate events.

If audit storage itself is unavailable, return a safe **503 `AUDIT_UNAVAILABLE`**.
Do not pretend a failure event exists when persistence is impossible. A commit
exception has a distinct **503 `AUDIT_OUTCOME_UNCERTAIN`** result: the client must
refresh the item and log before retrying. Do not write a contradictory failure row
or assert rollback when the database may have committed before acknowledgement
was lost. The response carries the server-generated event UUID for investigation,
not an assertion that a row exists. A serialization failure after a confirmed commit
keeps the true success event and returns a safe error; it does not add a false failure.

Existing role-change audit rows commit inside the same boundary as the role change
and new event. Unchanged role attempts add the new `unchanged` record without
inventing an old-style RoleChangeAudit change. Question IDs/versions remain intact.
A rejected question remains inactive, and revising a published question leaves its
old active version intact until the new draft is published.

## Privacy and access

The existing closed AuditEventInput schema and read API are unchanged. Only event ID,
UTC time, action, actor ID, target type/ID, outcome and fixed result code are recorded.
No request body, token, email, question text, answer, review note, arbitrary metadata,
or raw exception text is copied into an event. Unexpected endpoint failures receive
a generic response rather than leaking driver/serialization details. Authentication,
current-role checks and MFA requirements remain the existing dependencies. There
is still no public event-writing, editing, deleting, export or undo API.

## Test pyramid and checks

- Fast contract/transaction tests use real SQLAlchemy with file-backed isolated SQLite.
  They prove multiple internal service commits stay non-durable until the audit write,
  rollback after service commits, audit-outage rollback, creation target handling,
  unchanged actions, privacy contracts, duplicate prevention, concurrent attempts,
  failed-attempt persistence, and both sides of an uncertain commit.
- HTTP adapter tests use real FastAPI and a small transactional test domain. They cover
  nested router inclusion, the real new route wrapper, 401/403/422 errors before the
  endpoint, malformed JSON, no-change results, failure after internal commit, 503
  responses, post-commit response errors, and ContextVar cleanup. They do not replace
  tests of the real app's authentication/domain services.
- Application tests use the real API router, existing signed-token/MFA fixtures,
  SQLModel models, actual role/question services, and the real audit recorder.
  They run on SQLite, then repeat on local PostgreSQL when RUN_DB_INTEGRATION=1.
  PostgreSQL creates a UUID-named temporary schema inside an outer transaction and
  rolls it back; no application tables are dropped, truncated, stamped or migrated.
- Existing domain test databases often create a subset of SQLModel tables. The test
  plugin adds the audit table after metadata creation instead of disabling recording.
  A disposable fallback audit database covers pre-dependency failures/token-only
  test doubles. Real domain tests bind failures to their own real database.

See the package's VALIDATION.txt for what was actually executed in the authoring
workspace. The complete local backend gates are still required. No frontend or
browser testing is claimed for this backend-only increment.

## Technical references

The implementation uses documented transaction-joining and APIRoute extension points:
- SQLAlchemy: https://docs.sqlalchemy.org/en/20/orm/session_api.html#sqlalchemy.orm.Session.params.join_transaction_mode
- FastAPI: https://fastapi.tiangolo.com/how-to/custom-request-and-route/
