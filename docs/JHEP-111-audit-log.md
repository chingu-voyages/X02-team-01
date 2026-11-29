# JHEP-111 — Record Administrator Actions in an Audit Log

## Status and boundaries

Checkpoint 1 supplies the database/schema foundation, internal recorder, read-only
administrator API, automated tests, and a design prototype. It does **not** yet
record existing role/question actions automatically or add a production frontend.
No existing role/permission history is removed, rewritten, or backfilled.

Prepared against `dev` commit `a626c1bc7eca13516ac6d5a22bdbf1c1c0e138cf`.
The migration follows `a12089d0e111`. The application helper checks the real local
migration graph and the two replaced files before copying anything.

## Proposed viewer — approval pending

Open [the responsive HTML prototype](JHEP-111-audit-log-wireframe.html) locally.
It uses fictional example records, not live application data. Its filter and
pagination controls demonstrate behavior; the production viewer is a later checkpoint.

Dashboard → Audit log. The desktop view has When (UTC), Admin / actor, Action,
Item, and Outcome columns. Small screens show labelled cards rather than forcing
a five-column table to scroll horizontally. Contributors can perform some question
workflow actions, so the actor label must not falsely identify every actor as an admin.

Visible labels, explicit Apply/Clear controls, previous/next pagination, a refresh
button, clear failure text, and generous touch targets are part of the proposed
interaction. Newest-first ordering is not configurable in this scope. Date boundaries
and displayed timestamps use UTC. Names should be resolved for authorized viewers
from existing accounts, with an ID fallback for unavailable accounts; names/emails
are not duplicated in the persisted audit payload. The first API version returns
IDs only; actor-name enrichment and the actor selector belong to the viewer checkpoint.

Loading, no activity, no matching activity, load error with retry, invalid date
range, keyboard focus, and reduced-motion states are included in the prototype.
The mobile view preserves the same information. There are no edit, delete, export,
undo, before/after-content snapshot, or monitoring integrations.

## Event contract

The closed action vocabulary reserves the AC1 event names:

| Action | Target |
| --- | --- |
| `account.role_changed` | Account ID |
| `question.created` | Question ID |
| `question.edited` | Question ID |
| `question.submitted` | Question ID |
| `question.review_started` | Question ID |
| `question.approved` | Question ID |
| `question.rejected` | Question ID |
| `question.published` | Question ID |
| `question.retired` | Question ID |

A reserved name does **not** claim that a distinct workflow currently exists or is
wired. Checkpoint 2 must map the actual service transitions, including imports,
before enabling recording. Approval and publication must not be invented as two
separate user attempts when the application currently performs one combined action.
Changes-requested and grading-permission events require an explicit event-list
scope decision; this checkpoint does not silently add them to AC1.

Each record contains exactly: event ID, UTC timestamp, action, actor ID, target type,
target ID, success/failure, and a fixed result code. No arbitrary dictionary,
request body, password, token, email, answer, question content, note or exception
text is accepted. Unknown actor/target IDs may be null for failed attempts. Successful
events require both IDs. Known-but-missing target IDs are retainable without a foreign
key to a now-deleted item.

A no-change attempt can be represented as success + `unchanged`; it is not an invented
state change. One server-generated event ID identifies one attempt. Repeated writes
of that event ID are rejected by the primary key; distinct user attempts get distinct
IDs. This is not an HTTP retry/idempotency mechanism by itself.

## Audit-write failure rule — proposed, not approved

AC4 requires agreement with Juan before workflow behavior changes. Proposed default:
commit a sensitive business mutation and its success event in the same database
transaction. On a required audit-write error, roll back and return a clear failure;
do not claim that the mutation was saved. A failure event for an unsuccessful action
must be recorded after the failed business transaction is rolled back, so the audit
record is not rolled back with that transaction.

If the database/audit store is itself unavailable, persistence of a failure event
cannot be guaranteed. Report the failure truthfully; never fabricate a stored log.
An ambiguous connection loss during COMMIT also cannot justify claiming that nothing
changed: the integration must distinguish that case and require state verification.
Do not expose SQL parameters or raw exception messages in the API or logs.

`record_audit_event()` only stages and flushes. It deliberately does not commit or
roll back the caller's transaction. The application integrations and their error
responses are not present in this checkpoint. Existing service behavior therefore
remains unchanged while this proposal is reviewed.

## Read API

`GET /admin/audit-logs` under the existing API v1 router.

Uses the existing `require_administrator` dependency, including its current-user and
MFA checks. There are no public create/update/delete routes, and success responses
include `Cache-Control: private, no-store`.

Optional query parameters: `date_from`, `date_to` (inclusive UTC dates), `action`,
`actor_id`, `outcome`, `limit` (1–100, default 25), and `offset` (nonnegative).
Invalid filters receive 422. Results are ordered by timestamp descending and then
UUID descending for deterministic ties. Responses include items, total, limit,
offset, and has_more. Offset pagination can shift when new events arrive between
requests; do not describe it as a point-in-time snapshot.

The table is application-read-only, not cryptographically tamper-evident or immutable
against privileged SQL operators. IDs have no cascading foreign keys. Destructive
migration downgrade is deliberately blocked; normal forward deployment and older
application code can leave the additive table in place.

## Checkpoints and test pyramid

1. **Foundation (this package):** schema, migration, recorder, filtered admin read API,
   privacy contracts, database tests, and UI prototype.
2. **Workflow recording:** actual role/question/import transitions; authenticated,
   anonymous and validation failures; one record per attempt; successful, failed and
   no-change attempts; approved audit-write failure policy; regression tests proving
   roles, review transitions and publication rules retain their approved behavior.
3. **Production viewer:** admin navigation, usable actor labels/selector, responsive
   table/cards, filters/pagination, loading/empty/error states and keyboard behavior;
   frontend unit/component coverage and a small set of real-application Playwright
   scenarios, then full regression gates and manual QA.

The foundation tests cover all event names, sensitive extra-field rejection,
timestamp normalization, cross-field validation, pagination bounds, real migration
DDL, database check constraints, no cascade deletion, preservation of the older role
audit table, typed persistence, rollback, duplicate IDs, deterministic ordering, UTC
date boundaries, combined filters, 401/403 responses, safe response fields, and
absence of public mutation routes. PostgreSQL-specific tests run in a temporary
transactional schema and refuse non-local database hosts.

Before completion, add endpoint-level tests for denied/invalid mutation attempts
that fail *before* entering a service, commit failure/uncertainty, concurrent attempts,
import paths, no accidental raw-error leakage, and retained legacy audit history.
A service-only decorator cannot satisfy those early-failure cases on its own.

The final Playwright slice should cover: admin changes a role then finds the event;
question publishing creates the right event; denied access does not expose records;
mobile filtering and pagination; keyboard-only use; and loading/error/retry without
losing filters. Mocked browser API tests complement, rather than replace, real
backend integration. No browser E2E or production UI is supplied in checkpoint 1.

## Validation performed in the authoring workspace

65 tests passed: `test_audit_log_contracts.py` and `test_audit_log_migration.py`.
An additional 8 installer-safety tests passed against temporary Git repositories.
The latter executes SQLite migration DDL and compiles PostgreSQL DDL; compilation
is not a real PostgreSQL execution. Application/storage/API tests, real PostgreSQL,
Ruff, and the full repository suite require the local project environment.
SQLModel and Ruff were unavailable in the authoring workspace. Browser rendering
and accessibility checks for the prototype remain unverified here.

## References

Repository baseline: https://github.com/chingu-voyages/X02-team-01/tree/a626c1bc7eca13516ac6d5a22bdbf1c1c0e138cf

Existing role behavior: `backend/app/services/admin_user_service.py` and
`backend/app/models/role_change_audit.py` at that baseline.

Transaction behavior: https://docs.sqlalchemy.org/en/20/orm/session_transaction.html

Logging data minimization and failure testing:
https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
