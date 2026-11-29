# JHEP-73 — Open Answer Review from Completed Exam Results

## Learner journey and scope

A submitted practice exam offers **Review Answers** from its own Results Summary. The existing JHEP-37 question list and JHEP-72 read-only question detail are the destinations; this ticket does not recreate them. A submitted attempt awaiting manual grading is still reviewable, but the result is provisional and has no final pass/fail outcome.

```mermaid
flowchart TD
    A[Completed attempt results] --> B[Review Answers]
    B --> C[Same attempt's saved question list]
    C --> D[Historical question detail]
    D --> C
    C --> A
    B --> E[Review unavailable]
    E --> A
    E --> C
```

- Results must be successfully loaded for the same submitted attempt before the review action is offered. The configured destination must match the canonical review URL. Invalid, missing, or external destinations are not rendered as review actions. Valid uppercase UUIDs in bookmarked results URLs are normalized to the API's lowercase UUID spelling after validation.
- The CTA has a distinct primary visual treatment, descriptive text, a native link, an accessible description, visible keyboard focus, and a full-width mobile layout with a minimum 44 CSS px height. The secondary action returns to the practice-exam catalog. The review list has an explicit Back to Results link even while loading or if review retrieval fails.
- The browser routes are `/exams/{attemptId}/results` and `/exams/{attemptId}/review`. The review endpoint is authenticated, owner-only, submitted-only, and preview-only. It preserves the saved pinned versions and positions. Unknown and foreign attempt IDs are indistinguishable to an unauthorized authenticated caller. No grading, saving, or submission is initiated by navigation.
- A configured destination is not a promise of live service availability: if the review request fails after navigation, the existing review error state and return path handle the failure. The entry does not preflight the review API on every results visit.

## Acceptance criteria and verification

| Criterion | Coverage |
|---|---|
| AC1 — Review Answers entry | `src/lib/completed-review-entry.test.ts`, `src/features/results/ResultNextSteps.review-entry.test.tsx`, `src/features/results/ReviewEntry.jhep73.integration.test.tsx`; results CTA on completed/pending-grade attempts and no action on invalid, missing, mismatched, unfinished or failed data. |
| AC2 — Correct attempt | `backend/tests/test_jhep73_review_entry_api.py`, `backend/tests/test_jhep73_results_review_db.py`, `frontend/e2e/results-review-entry.e2e.ts`; ownership, UUID tampering, two distinct attempts sharing a published exam, saved question order, and attempt-scoped links. |
| AC3 — Preserve results and handle errors | Backend state snapshots and browser before/after snapshots of the saved attempt and results, no browser exam writes, error/return/retry behavior, unfinished-review denial. Existing JHEP-37/72 tests additionally verify list and detail security, retry, historical content, and privacy. |
| AC4 — Accessibility and responsive navigation | Named link and description, visible focus and keyboard activation, distinct primary/secondary actions, measured 44px targets and no horizontal page overflow at 320/375/768/1024/1440px; touch-enabled Chromium mobile context, refresh and direct uppercase UUID revisit. |

Paths in the table without a `frontend/` prefix are relative to `frontend/`. The new browser suite uses fresh fixture learners and real API requests, except deliberate HTTP 503 responses injected into the browser in the mobile recovery scenario. Existing suites cover finishing an exam through the actual live-exam UI, individual question detail, and the long deferred-feedback question list. The new suite sets up completed attempts through the real submission API to isolate the entry flow, not to replace those existing UI tests.

## Release gates

Use a disposable LOCAL PostgreSQL database. The browser fixture seeders create fresh data that persists locally. Do not run seed scripts, E2E, or PostgreSQL integration tests against production or a shared environment. Existing Playwright configuration runs local frontend/backend web servers and global seed setup; stop any stale processes on those ports before testing a new branch.

From the repository root:

```bash
docker compose up -d --wait postgres
```

Backend (`backend/`):

```bash
.venv/bin/python -m ruff check .
.venv/bin/python -m ruff format --check .
RUN_DB_INTEGRATION=1 .venv/bin/python -m pytest -q -rs
```

Frontend (`frontend/`):

```bash
npm run lint
npx next typegen
npx tsc --noEmit
npx vitest run
npm run build
```

Focused browser suites and complete browser regression (`frontend/`):

```bash
npx playwright test e2e/results-review-entry.e2e.ts e2e/completed-exam-review.e2e.ts e2e/individual-question-review.e2e.ts --project=chromium --workers=1 --reporter=list
npx playwright test --project=chromium --workers=1 --reporter=list
```

Record the actual test totals, skips and failures when running the gates. Passing the targeted suite alone is not a full regression result. No new dependencies, schema migration, or scoring changes are introduced by this checkpoint.

## Manual accessibility and product acceptance

- [ ] Verify the CTA placement and labeling against the actual updated Wireframe 08 and destination Wireframe 19.
- [ ] Check keyboard-only traversal and visible focus on Results, Review, and Back to Results.
- [ ] Use an actual screen reader to verify the link name, associated description, heading order, and error announcement.
- [ ] Check actual phones and desktop browsers, text zoom to 200%, and contrast in the rendered UI. Emulated viewport/touch tests are not equivalent to an actual device, screen reader, or WCAG audit.
- [ ] Verify both passed and failed results, pending manual grades, and error recovery without changing answers or score.
- [ ] Confirm release test logs and product-owner acceptance before closing JHEP-73.
