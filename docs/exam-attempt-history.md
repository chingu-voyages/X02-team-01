# Learner practice exam history (JHEP-199)

`/history` lists the current authenticated account's submitted attempts, newest
first, with a separate entry for each completed retake. Each entry opens
`/exams/{attemptId}/results`; the existing completed-answer review remains the
only review implementation. Pending written grading suppresses final scores and
pass/fail in the history list. Legitimate manual grading can update the same
attempt's persisted result. No new scoring rule is introduced.

## Historical integrity

The attempt saves the configured exam title and certification name when it is
created, along with its existing question-version assignments and passing
threshold. History prefers the saved names and the existing result route
returns the same saved titles. Neither history nor review depends on whether a
catalog entry is still published. An active replacement version never changes
an older attempt's question assignment. Normal editorial changes must preserve
pinned versions; this is not protection against arbitrary database writes.

Migration `b199a12089d0` extends `a12089d0e111`. It adds two nullable name
columns and backfills them for existing attempts using their exact recorded
foreign keys and the catalog names available at migration time. **Names changed
before the migration cannot be reconstructed.** Attempts without a configured
exam ID retain a null exam name; no exam identity is inferred. Rows created by
legacy scripts without snapshots use current catalog names in history and a
neutral title in results if no saved name is present. Normal application starts
record both applicable names. The migration does not update grades, scores,
responses, attempt IDs or question assignments. Downgrade is intentionally
blocked because it would permanently remove captured historical titles.

Apply migrations and run the integration suite only against a disposable local
development/test PostgreSQL database. Verify a single Alembic head before and
after integration with `dev`. Back up and review any deployment separately.

## API

`GET /api/v1/exams/history` uses the existing full-session bearer-token guard.
The response is a read-only, uncached `{ "attempts": [...] }` summary without
answer text, keys, or question content. `GET /api/v1/exams/{attempt_id}/results`
now additionally exposes nullable `exam_name` and `certification_name` from the
attempt's name snapshots. All existing scoring fields and attempt ownership
checks remain unchanged.

## Verification

- History API and PostgreSQL tests cover ownership, retakes, ordering, empty
  lists, pending grading and read-only data access.
- Historical integrity tests exercise the real published-exam start,
  submission and grading services in both feedback modes; retirement, retakes,
  title/threshold edits, unpublishing, pinned review and real manual grading.
- Migration tests validate the graph and backfill against isolated PostgreSQL
  tables, retaining legacy identities and existing results.
- Results component tests cover the saved title, certification fallback, and
  a neutral title rather than fabricated demo metadata.
- Browser journeys, actual mobile layout, full regression and product-owner
  sign-off remain separate release gates.

### Browser verification (JHEP-199)

Use only the disposable local PostgreSQL database with migration
`b199a12089d0` or a compatible descendant applied. Run from `frontend/`:

```bash
npx playwright test e2e/exam-history.e2e.ts --project=chromium --workers=1 --reporter=list
npx playwright test e2e/exam-history.e2e.ts e2e/completed-exam-review.e2e.ts e2e/individual-question-review.e2e.ts --project=chromium --workers=1 --reporter=list
```

The suite creates fresh, verified fixture learners and uses authenticated
HTTP starts, answers, submissions and history/results reads. The guarded
local fixture helper invokes the existing manual-grading service and edits
only the marked test exam; the existing question-review fixture retires and
replaces its own pinned version. No production catalog or object storage is
needed. Fixtures persist in the disposable local database. The 503, malformed
payload and 40-entry layout tests intentionally intercept history responses;
these are frontend stress tests, not claims of persisted data or API load
capacity. The shared Playwright global setup also seeds demo records.

| Scenario | Browser assertions |
| --- | --- |
| Retakes and persistence | Ordered distinct attempts, unfinished exclusion, exact result and review routes, no exam mutations on history navigation, reload and new sign-in. |
| Historical edits and grading | Pending score hidden; final manual grade changes the same entry; saved name, certification, timestamp, threshold and question version survive retirement and unpublishing. |
| Account isolation | Guest receives 401, another learner sees only their own empty history, foreign and unknown result/review IDs return indistinguishable 404 responses. |
| Request failures | Held request shows loading; 503 and malformed payload show a recoverable error; retry restores real data. |
| Responsive stress | 40 long-title entries at 320, 375, 768, 1024 and 1440 CSS pixels, no horizontal page overflow, first/last result links remain usable. |
| Touch and keyboard | Touch-enabled mobile drawer and return journey, 44px targets, Escape dismissal and focus restoration, landscape history. |

Automated checks do not replace manual screen-reader, actual-device, zoom,
contrast or design sign-off. Record the actual test outputs before merge.
