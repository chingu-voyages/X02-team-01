# JHEP-200 — Real-backend journal verification

## Checkpoint 3 scope

This adds browser verification, a separate Playwright configuration, and a read-only
local database preflight/snapshot utility. It does not change application routes,
UI components, permissions, grading rules, dependencies, migrations, or CI workflows.

The suite has **12 scenarios**, run in **two Chromium projects**: desktop and
mobile emulation (24 executions). Mobile emulation is not a physical-device test,
and Chromium is not Firefox or WebKit coverage. The successful workflows use the
real Next.js proxy, FastAPI authentication/services, and local PostgreSQL.

The inherited navigation, history, and question-review seed scripts create fresh
randomly named local learners and catalogs per scenario. They do not reset existing
accounts or clear a database. The grading scenario uses the existing real grading
service with a non-login fixture actor, not a production administrator account.
Test records remain in the disposable local database for diagnosis. There is no
automatic cleanup that deletes records or volumes.

## Authored coverage — not a test result

| Acceptance criterion | Browser/API evidence asserted |
| --- | --- |
| AC1: save/unsave without duplicates | Save from completed review; remove from review and journal; five simultaneous real PUTs retain one entry/creation date; double-click pending-state protection; lost successful save response recovered by a real GET |
| AC2: persisted journal with context | Empty/list states; refresh; logout and real sign-in; source exam/certification, original attempt date, saved date and grading status; no attempt ID in card text, tooltips or accessible link names; newest-first retakes; real 21-entry pagination; browser back/forward and neighbor-review return context |
| AC3: original historical review | Existing question-review route; original answers and multi-select results; unanswered and pending written answers; retire original/publish replacement; later real manual grading; historical names survive rename/unpublication |
| AC4: removal leaves history intact | Before/after read-only snapshots compare every field of attempt, pin, response, question-grade and result rows; separate saved retake survives; stale-card removal after another tab removes it |
| AC5: flags and feedback stay separate | Immediate and deferred active attempts return 409 for journal state/save/remove; flags never create entries; completing an attempt does not auto-save flags; fresh retake flag remains false |
| AC6: ownership and usable states | Two separately authenticated accounts; foreign and unknown resources produce matching errors; direct journal read/save/delete/review denied; missing authentication; malformed IDs/pagination; same-browser account switch; invalid credential clears private UI |
| Responsive/keyboard | Desktop and mobile menu entry; 320/375/390/768/1440px overflow checks; 44px action targets; long titles/Unicode; keyboard review/return; Cancel gets focus; cancellation and successful removal restore focus; screenshot artifact at 320px |

The read-only snapshot helper intentionally excludes the journal table: journal
writes are expected. Its fixture-only checks do not replace production ownership
checks, which are exercised through HTTP separately.

## Deliberate fault injection

Successful business responses are not mocked. Two reliability scenarios inject
failures: a list/removal 503, and a successful real PUT whose browser response is
aborted after the database commit. This distinction matters: a fault-injection test
is not proof of a real network outage, but it exercises the UI recovery path with
real persisted data. The invalid-session scenario uses a genuinely invalid token
against the real auth layer; it is not an assertion about time-based JWT expiry.

## Running

Use the checkpoint ZIP's `check.py --repo . --confirm-local` from the repository
root, on `feature/JHEP-200-answer-journal`, with disposable local PostgreSQL running.
The runner picks `backend/.venv/bin/python`, then `.venv/bin/python`, or accepts
`--python /absolute/path/to/venv/bin/python`. It preserves interpreter symlinks so
it does not accidentally switch to system Python. Node >=22.12 and the project's
installed dependencies are required.

Install the matching Chromium binary when needed:

```bash
(cd frontend && node node_modules/@playwright/test/cli.js install chromium)
```

The runner performs read-only database/schema checks, full backend lint/format,
backend unit/API and opt-in PostgreSQL integration suites, full frontend lint and
Vitest, a fresh production build, TypeScript, and then this browser suite.

Browser tests use dedicated local ports **8020** (backend) and **3040** (frontend),
with `BACKEND_PROXY_TARGET` fixed to the test backend. Existing servers are not
reused; occupied ports cause a clear failure. The suite lives in `frontend/e2e-journal/`, outside the default `e2e/`
discovery directory, so ordinary E2E runs do not accidentally invoke this dedicated
configuration. The Playwright configuration does not
run the shared global setup or create/reset shared demo administrators. Tests run
headlessly, one worker at a time, with no automatic test retries or fixed sleeps.

The runner does not migrate, reset, commit, push, install packages or kill existing
processes. It formats only the two new backend test-support files. The browser
server processes it starts are managed by Playwright.

## Evidence and diagnostics

- HTML report: `frontend/playwright-report/journal/index.html`.
- Failure screenshots/traces/video and the 320px screenshot:
  `frontend/test-results/journal/`.
- View the report from `frontend`:
  `node node_modules/@playwright/test/cli.js show-report playwright-report/journal`.
- Stop at the first failure. Preserve the error and trace; do not replace real
  responses with fixtures or force-click hidden controls to make a test pass.
- Reports/traces contain fixture answers and may include tokens. Keep them local;
  redact sensitive details before sharing. Do not commit reports or credentials.

No actual browser result is asserted by this document. Record the local runner
output and GitHub CI separately. Existing CI may run the new backend tests and
TypeScript checks; this package does not add a GitHub Actions browser job.

## Remaining acceptance work

Manual checks still include physical touch use, screen-reader announcements and
reading order, 200% browser zoom, contrast, real keyboard tab order/focus visibility,
and browser back/forward behavior. Review the 320px screenshot rather than relying
only on overflow assertions. No automated accessibility conformance claim is made.

PO acceptance, approved desktop/mobile frames, and the final navigation label under
JHEP-177 remain separate. The existing working label **Journal** and page title
**My Answer Journal** are unchanged. Full older history/review/navigation E2E suites
remain separate regression runs; this journal suite covers those shared behaviors
only along the journal paths enumerated above.
