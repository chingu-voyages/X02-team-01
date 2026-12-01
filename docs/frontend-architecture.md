# Frontend architecture and migration guide

**Status:** Target architecture agreed for JHEP-233; migration is incremental, not yet complete.
**Source inventory baseline:** `a3964c0d330dd0fb02ebfdf8e710c2b2051f0917` (Checkpoint 5A).
**Scope:** Next.js frontend. Backend endpoints, security policy, route URLs, database schema, Lapis theme, and user-visible behavior are not changed by directory migrations.

## 1. Principle: feature ownership first

A developer should be able to find the screen, UI, state, rules, API contract, and tests for a feature in one place. Use a feature-first structure with a few explicit layers inside larger features. Avoid both global dumping grounds and excessive nesting for small features.

```text
frontend/
  src/
    app/                    # Next.js entry points, layouts, route handlers, CSS
    features/
      auth/                 # Login, registration, session, recovery, MFA
      admin/
        dashboard/
        question-bank/
        question-import/
        exam-management/
        catalog/
        manual-grading/
        user-management/
        reports/
      exams/
        selection/
        attempt/
        recovery/
        results/
        review/
        history/
      answer-journal/
    shared/
      api/                 # Feature-independent transport and errors
      components/
        ui/
        feedback/
      hooks/               # Only genuinely reusable lifecycle primitives
      utils/
      types/               # Only cross-domain generic types
      testing/             # Generic test support, not feature fixtures
  e2e/                     # Browser journeys; retain existing location
  scripts/                 # Repository tools, not shipped application code
```

Keep the root app layout and role-aware navigation shells in an application composition layer (e.g. `app/_components/`), not a generic `shared` layer if they import authentication or domain-specific navigation. A visual-only PageHeader belongs in shared. Add a dedicated audit-log feature only when its implementation and ownership are confirmed. Never invent empty folders to match this diagram.

For a larger feature such as `admin/question-bank/`:

```text
question-bank/
  screens/                 # Full screen composition
  components/              # Visible, accessible UI
  hooks/                   # React state and workflow coordination
  domain/                  # Pure validation, calculations, transformations
  api/                     # Typed endpoint functions and media operations
  types/                   # Domain-specific types, if separate files help
  index.ts                 # Optional explicit public entry point
```

Tests live beside their source. Feature fixtures live beside the tests using them. A small feature may stay flat. A file can contain small private helpers when they serve its single responsibility. Do not introduce a separate class or service layer solely to satisfy a folder convention.

## 2. Dependency rules

- `app/` composes feature screens and application layout, handles route params, authentication boundaries, Suspense, metadata and server/client requirements. A route handler remains in `app/api/`.
- Screens compose feature hooks and UI components. Components may hold local UI state (expanded state, focus, selection) but should not duplicate a feature's data-fetching or mutation workflow.
- Hooks coordinate requests, validation, errors and state transitions. Pure domain functions do not import React, fetch, browser globals or UI components.
- API functions use the shared transport or an explicitly justified endpoint-specific transport. They should not import a screen or hook. Storage adapters and recovery queue mechanics are infrastructure within their owning feature, not pure domain logic.
- Shared modules cannot depend on feature or route modules. Features may depend on shared. Cross-feature imports must be explicit, justified, and preferably use a narrow public module. Do not create cycles or turn an `index.ts` barrel into a grab bag. Preserve `"use client"`, server-only boundaries, and type-only imports.
- Authorization, JWT validation, grading integrity, publication rules, and database consistency remain server responsibilities. Client-side validation improves UX but does not replace the server.

```text
app -> screen -> components
              -> feature hooks -> domain functions (pure)
                               -> feature APIs -> shared API client
                               -> feature adapters (storage, save queue)
```

## 3. Ownership map for existing modules

These are **proposed destinations**, not instructions to move every file blindly. The static inventory determines actual callers; mixed modules should remain together until their consumers and contracts are understood. Test files move with the module they cover. Keep existing file names during the first move-only commits; naming cleanup is a later, separate review.

| Current source | Proposed owner / destination |
| --- | --- |
| `features/admin/question-bank/` (create, edit, list, detail, review actions) | `features/admin/question-bank/` grouped by responsibility |
| `features/admin/question-bank/Import*`, `QuestionImportScreen`, `useImportOperation` | `features/admin/question-import/` after resolving duplicate import components |
| `features/questions/ImportCatalogResolution.tsx` | `features/admin/question-import/components/` (confirmed live import-preview caller) |
| `features/questions/NavigatorLegend`, `QuestionSetPager`, `QuestionTile`, `OptionItem` | `features/exams/attempt/components/` or explicitly shared exam UI if review also uses them |
| `features/questions/AdminQuestionsPage`, filters, tables and results | Investigate reachability before assigning or removing; old and new implementations are not interchangeable |
| `features/questions/QuestionControls` | Determine callers before assignment |
| `features/categories/` | `features/admin/catalog/` for administrative screens; check `PracticeCategoryCard` separately |
| `features/manual-grading/` | `features/admin/manual-grading/` |
| `features/admin/QuestionPerformancePage`, `useScopedReport` | `features/admin/reports/` (report hook shared with dashboard; keep in common admin module if both depend on it) |
| `features/admin/dashboard/`, `exam-management/`, `user-management/` | Keep feature ownership, organize only where helpful |
| `features/exam-selection/`, `exam-history/`, `exam-review/`, `results/` | `features/exams/{selection,history,review,results}/` |
| `features/exams/` (existing active-exam UI) | `features/exams/attempt/`, recovery UI under `recovery/` if appropriate |
| `features/answer-journal/` | Keep feature ownership; explicit dependency from exam review to journal save control |
| `features/auth/` | Keep login/register/reset/security; session provider and token-scope utilities under `session/` when migrated |
| `hooks/useAdminUsers`, `useAdministratorPromotion` | `features/admin/user-management/hooks/` |
| `hooks/useManualReview`, `useManualGradingQueue` | `features/admin/manual-grading/hooks/` |
| `hooks/useExamAttempt` | `features/exams/attempt/hooks/` (move only; do not rewrite recovery logic in this step) |
| `hooks/useAnswerJournal` | `features/answer-journal/hooks/` |
| `hooks/useAdminOperation` | Admin common hook; consider shared only if semantics are generic and lifecycle tests agree |
| `lib/admin-question-api`, `question-form-utils` | Question Bank API / domain; keep UI-specific helpers near components |
| `lib/question-import-api`, `question-import-catalog-api`, `import-utils` | Question Import API / domain or presentation helpers |
| `lib/admin-catalog-api` | Admin Catalog API, public contract for question editor/import consumers |
| `lib/admin-practice-exam-api`, `exam-management-utils`, `exam-question-mix-api`, `exam-question-mix` | Admin Exam Management API / domain |
| `lib/admin-dashboard-api` | Dashboard/report API; share explicitly between those features |
| `lib/admin-users-api`, `admin-promotion-api`, `user-management-ui` | Admin User Management API / UI helpers |
| `lib/manual-grading-api`, `manual-grading-ui` | Manual Grading API / UI helpers |
| `lib/category-api`, `practice-exam-api`, `unfinished-exams-api` | Exam Selection API; verify all consumers first |
| `lib/exam-api`, `exam-response`, `exam-draft-text`, `essay-response`, `question-states`, `exam-submission` | Exam Attempt API / domain, with narrow exports for shared exam contracts |
| `lib/exam-recovery-api`, `exam-recovery-journal`, `exam-recovery-revision`, `exam-save-queue` | Exam Recovery API / adapters / domain as appropriate |
| `lib/exam-history`, `exam-results`, `exam-review`, `exam-question-review`, `completed-review-entry` | Exam History / Results / Review; separate endpoint code from pure transformations only in later commits |
| `lib/journal`, `journal-ui` | Answer Journal API / domain / UI helpers |
| `lib/format-score-percent` | Exam common formatting or shared only if truly generic |
| `lib/api-client`, `lib/utils` | `shared/api/`, `shared/utils/` after checking consumers and generator configuration |
| `types/*.types.ts` | Owning feature; common exam response contracts can live in `features/exams/types/` |
| `components/ui/`, `components/MarkdownPreview`, presentation-only layout elements | `shared/components/` after updating imports and shadcn aliases |
| `components/layouts/Console`, `AdminShell`, `Navbar` | App composition, preserving role and session-dependent behavior |
| `data/*.json` | Verify production/demo/test references before moving to fixtures or removing |

### Confirmed initial findings

- `app/admin/questions/page.tsx` renders `features/admin/question-bank/QuestionBankScreen` inside Suspense. The older `features/questions/AdminQuestionsPage` is a candidate for investigation, not proven obsolete.
- `features/admin/question-bank/ImportPreviewStep.tsx` imports `features/questions/ImportCatalogResolution`, even though an admin-local module with the same filename exists. Do not assume the local copy is active or replace one with the other based on naming.
- `features/exams/QuestionNavigator.tsx` imports `NavigatorLegend`, `QuestionSetPager`, and `QuestionTile` from `features/questions`; `QuestionRenderer.tsx` imports `OptionItem` there. This directory is not wholly obsolete.
- `app/admin/questions/[questionId]/edit/page.tsx` contains edit orchestration. Extract a screen in a later behavioral-preserving refactor, rather than during the move-only migration.
- `app/dev-results/page.tsx` is an integration route guarded by `NODE_ENV`. Assess development usage before removing it.
- `components.json` still has `@/components`, `@/lib/utils`, `@/lib`, and `@/hooks` aliases. Update these when the corresponding shared modules move; `tsconfig.json` already maps `@/*` to `src/*`, and Vitest uses `vite-tsconfig-paths`.

## 4. Naming and readability

| Concern | Convention |
| --- | --- |
| Screens | `QuestionBankScreen.tsx` |
| Components | `QuestionImageField.tsx` |
| Hooks | `useQuestionSubmission.ts` |
| API modules (new or separate rename commit) | `questions.api.ts` |
| Types | `question.types.ts` |
| Domain | `questionValidation.ts`, `questionPayload.ts` |
| Tests | Source name + `.test.ts` or `.test.tsx`; `.integration.test.tsx` when useful |
| Browser tests | Existing `.e2e.ts` naming |

Review source files over 300 lines for cohesion; consider decomposition above 500 lines, but never split solely for a metric. Do not hide business logic in JSX or giant effects. Keep effects focused, explicit dependencies, and scoped cleanup. Prefer discriminated unions for workflows over competing booleans when states are mutually exclusive. Use meaningful names and comment the reasoning behind non-obvious rules, not the obvious syntax. Preserve Lapis design tokens and accessibility behavior.

## 5. Run the dependency inventory (Checkpoint 5B)

From `frontend/` with the project's dependencies installed:

```bash
node --test scripts/audit-architecture.check.mjs
node scripts/audit-architecture.mjs > /tmp/JHEP-233-architecture-audit.md
```

The read-only tool uses the existing TypeScript dependency to resolve relative and `@/` imports using `tsconfig.json`. It includes re-exports, type imports, literal dynamic imports, CommonJS requires and literal Vitest/Jest mock references. It reports module sizes, direct importers, application/test/tooling reachability, same-name modules, unresolved local imports and computed references. No packages are installed, no credentials are read, and no source files are modified.

It is conservative: all non-test `src/app/` modules and recognized framework entries count as application roots. It cannot prove a file is dead, distinguish runtime reachability from type-only reachability, recognize every framework convention, analyze computed module names, detect all CSS or non-JS references, or determine if exports are unused. Review `git grep`, configuration, documentation, E2E flows and manual usage before deletion. The report contains paths, not source bodies; keep it local or share with project collaborators. Do not commit the generated report unless the team explicitly wants a dated inventory snapshot.

## 6. Migration sequence and gates

| Checkpoint | Scope | Exit criteria |
| --- | --- | --- |
| 5B | Architecture guide + dependency inventory | Reviewed ownership, unresolved references investigated, baseline tests green |
| 5C | Shared infrastructure | Move generic UI, API client and helpers; update aliases and test mocks; preserve app shells |
| 5D.1 | Admin Question Bank and import | Split ownership, move tests, verify live duplicate implementation; no deletion yet |
| 5D.2 | Catalog, exam management, grading, dashboard/reports and users | Move one feature at a time; keep APIs and cross-feature contracts stable |
| 5E | Student exams and journal | Move selection/history/review/results then attempt/recovery; verify answer persistence and exact-attempt isolation |
| 5F | Auth/session | Move login, registration, reset and MFA/session; preserve timeout, redirects, enrollment and cancellation behavior |
| 5G | Cleanup | Remove only confirmed obsolete code in separate commits; enforce sensible import boundaries; document exceptions |
| 6 | UX/accessibility | Responsive and keyboard review; Chromium, Firefox, WebKit |
| 7 | Final regression/handoff | Full CI, backend and E2E gates, deployment smoke checks, final docs |

Move-only commit checklist: clean branch, record source/destination mapping, preserve file content where possible, update all static and mock paths (including relative imports), inspect `git diff --stat` and `git diff --check`, rerun the inventory, then targeted tests and full frontend gates:

```bash
npm run lint
npx next typegen
npx tsc --noEmit
npx vitest run
npm run build
```

Use existing Playwright configuration and local test environment for relevant browser journeys; do not run destructive E2E tests against production. Run backend tests and cross-browser smoke/acceptance gates before final merge. Separate behavior changes, moves and dead-code deletions into distinct commits. Rebase/merge with the team as necessary; do not move the entire frontend in one commit during active collaboration.

The migration is a target, not a release prerequisite at all costs. If the release window closes, stop after a verified checkpoint, preserve the working application, and document remaining work.
