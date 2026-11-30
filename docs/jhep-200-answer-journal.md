# JHEP-200 — My Answer Journal

## Checkpoint 2 scope

Frontend integration for checkpoint 1's owner-scoped, persisted saved-question API.
The journal is not a second grading system, question editor, or active-exam flag list.
No backend models, migrations, scoring rules, dependencies, or active-exam controls
are changed in this checkpoint.

## Navigation and interaction

- Learner navigation: **Journal** at `/journal`, immediately after My History.
  Contributors/administrators also have the same personal journal, matching their
  existing personal practice/history access. This is not an administrative view of
  other learners' bookmarks.
- Page title: **My Answer Journal**. Existing Practice Exams and My History labels
  are unchanged. `Journal` is the working label from the story/original lo-fi;
  final PO approval and JHEP-177 navigation reconciliation remain outstanding.
  This implementation does not claim approval of desktop/mobile frames.
- Completed question review mounts Save question / Remove saved question only
  after the shared completed-review request and its question list succeed.
- Journal cards show the pinned question preview, type, source exam/certification,
  original attempt date, saved date, and persisted grading status. Internal attempt
  IDs are not displayed in card text, tooltips or accessible link names; the
  existing authorized review route still uses the attempt ID.
- Cards have separate Review question and Remove actions. Removing from the list
  requires an inline confirmation, initially focused on Cancel. Cancel returns
  focus to the trigger; successful removal returns focus to the page heading.
- Review uses the existing `/exams/{attempt}/review/questions/{version}` route.
  `from=journal&journalOffset=N` preserves the explicit Back to journal destination
  when moving between neighboring original questions. Return destinations are
  fixed local routes, not arbitrary caller-supplied URLs.
- The list uses server pagination (20 per page), newest saved first. Explicit
  Refresh journal and fresh mounts obtain current saved entries and grading
  statuses. This checkpoint does not add background polling or live multi-tab
  synchronization. Browser-back behavior and real mobile layout remain E2E/manual
  checks, not implied by component tests.

## Reliability, privacy and accessibility

There is no optimistic success: a write must receive a valid server response.
A lost save/remove response in the review toolbar enters an uncertain state and
requires a GET to check the saved status before allowing another write. A ref lock
and disabled controls prevent repeat clicks during a pending request.

Journal state is scoped to token, attempt, and question version. Requests abort on
unmount/scope changes, and late responses cannot update a new account or log it out.
No tokens or journal contents are persisted in localStorage by this feature.
The existing API client supplies authentication and `cache: no-store`.

List deletion targets only the selected saved-entry ID. A 404 on a previously
listed entry is treated as already removed, followed by a fresh list request.
Other failures preserve the card and provide retry/cancel guidance. Removing the
last item on a page moves back to a valid page. A concurrent list/count mismatch
shows a recoverable message instead of an impossible range.

Server responses are validated and projected into preview-only DTOs. HTML in a
preview is rendered as text. The journal does not fetch or display answer keys;
those remain the shared completed-review service's responsibility. Unknown grading
statuses or malformed identifiers are rejected rather than reinterpreted.

The layout uses single-column cards and stacked actions at narrow widths; no
fixed-width table is introduced. Controls use minimum 44px sizing, visible focus
styles, descriptive labels, live status/error messages and reduced-motion-aware
loading indicators. These are implementation choices, not an accessibility audit
or a claim of verified WCAG conformance.

## Automated coverage authored in checkpoint 2

| Area | Cases |
| --- | --- |
| API helpers | DTO invariants, safe identifiers, duplicate entries, retakes, all grading/question types, pagination, dates, local return URLs, authentication arguments, abort signals, GET/PUT/DELETE methods, malformed success responses |
| Save control | Initial loading, saved-state restoration, save/remove, keyboard use, duplicate clicks, failed reads, uncertain writes, 401/403/404/409/422, token changes, old request rejection, mutation cancellation |
| Journal list | Loading/empty/error/retry, metadata, retakes, pending/manual grading, refresh, confirmation/cancel focus, removal/retry, already-removed entries, pagination, disappearing last page, concurrent count changes, account isolation |
| Shared review integration | Controls appear only after completed review; journal errors leave review usable; answer content stays read-only; return-to-journal context is preserved |
| Page/navigation | Authentication gates, bounded query parameters, no arbitrary return URLs, desktop/mobile menu links and active state |
| Frontend HTTP integration | Real journal helpers and API client with mocked HTTP transport: save -> remount -> list -> remove, bearer/no-store behavior, malformed HTTP success, literal preview rendering |

The mocked-transport integration tests are **not** real-backend E2E tests.
Checkpoint 1's PostgreSQL tests remain separate; this checkpoint does not rerun or
replace them.

## Still required before completion

- Run the full frontend lint, Vitest suite, production build, and TypeScript check.
- Checkpoint 3: real-backend Playwright journeys on desktop/mobile, persistence
  across refresh and sign-in, direct owner/foreign API access, repeat actions,
  retired/new question versions, separate retakes, active/deferred feedback safety,
  grading updates, and exam-history/review/flagging regression checks.
- Manual checks: 320/375/390px layouts, 200% zoom, long Unicode previews, keyboard
  order and focus after removal, screen-reader announcements, contrast, touch use,
  return navigation and browser back/forward.
- PO acceptance and approved desktop/mobile frames / final JHEP-177 label.
