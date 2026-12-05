# Developer handoff — Job Hackers Practice Exam Engine

**Scope:** Current implementation on the JHEP-247 cleanup branch, December 4, 2026. This is an implementation and maintenance guide, not a release approval or evidence of load capacity. Record final QA results on the PR.

## 1. System architecture

```mermaid
flowchart LR
    Browser[Browser] --> Web[Next.js frontend]
    Web -->|Same-origin API proxy| API[FastAPI web API]
    API --> DB[(PostgreSQL)]
    API --> R2[Cloudflare R2]
    API --> Mail[Configured email transport]
    Browser -->|Public image delivery| R2
    Worker[AI grading worker] --> DB
    Worker --> Provider[AI provider]
```

The Next.js App Router composes React screens and forwards API traffic through `/api/v1/*` using the server-side `BACKEND_PROXY_TARGET`. FastAPI owns authentication, authorization, exam and question workflow rules, grading and persistence. PostgreSQL holds durable state; SQLModel/SQLAlchemy provides database access and Alembic manages schema revisions. R2 stores immutable question images. The separately deployed, optional AI worker processes committed short-answer responses outside the web request path. AI feedback is provisional; it does not replace authorized final grading.

The repository uses Python 3.12 (backend `.python-version` and Dockerfile), Node 22 (frontend `.nvmrc` and Dockerfile), Next.js 16, React 19, TypeScript and Tailwind CSS v4. Local Compose uses PostgreSQL 17 and Mailpit. Render runs Docker services; GitHub Actions supplies CI/CD. See [configuration](configuration.md) and the [AI deployment runbook](jhep-194-render.md).

## 2. Where to make changes

### Backend (`backend/`)

| Location | Responsibility |
| --- | --- |
| `app/main.py` | Application setup, lifespan and error handlers |
| `app/api/v1/endpoints/` | HTTP contracts, route dependencies and request handling |
| `app/api/deps.py` | Authentication and role dependencies |
| `app/core/` | Settings and shared security primitives |
| `app/db/session.py` | Engine with connection pre-ping; request-scoped sessions |
| `app/models/` | Persisted domain models |
| `app/schemas/` | Request and response validation |
| `app/services/` | Business rules and transaction coordination |
| `app/repositories/` | Existing query and selection abstractions |
| `alembic/` | Versioned schema migrations |
| `scripts/` | Local seed/QA utilities and AI worker entry point |
| `tests/` | Unit, API, transaction and PostgreSQL integration tests |

Keep HTTP-specific concerns in endpoints, business rules in services, and database queries in the appropriate existing service or repository. Do not introduce new layers solely to satisfy a folder convention. Preserve transaction ownership and API response/error shapes when extracting helpers.

### Frontend (`frontend/src/`)

| Location | Responsibility |
| --- | --- |
| `app/` | Next.js routes, layout, API proxy and application composition |
| `features/` | Feature-specific screens and components, including admin, auth, exams and review |
| `components/` | Reusable UI and layout |
| `hooks/` | Existing shared or cross-cutting React hooks |
| `lib/` | API clients and shared domain/presentation helpers |
| `types/` | Shared TypeScript contracts |
| `data/` | Existing data modules |

Tests live alongside their source; browser journeys live in `frontend/e2e*`. Keep new feature-specific code near its owners. Separate presentation, pure rules and workflow state where helpful. Preserve the Innovator/Lapis styling, responsive layout and keyboard accessibility. The [frontend architecture guide](frontend-architecture.md) describes a longer-term target structure; its proposed destinations are not all implemented. Avoid large directory moves during release preparation.

## 3. JHEP-247 maintenance map

These paths describe the organization introduced by the cleanup. Existing entry points and shared contracts should be retained unless deliberately changing their consumers.

| Concern | Primary files (relative to owning directory) |
| --- | --- |
| Question import validation (`backend/app/services/`) | `question_import_validation_service.py` (batch orchestration), `question_import_validation_common.py`, `question_import_answer_validation.py`, `question_import_row_validation.py` |
| Administrative question authoring (`backend/app/services/`) | `admin_question_service.py` (writes and review transitions), `admin_question_read_service.py`, `admin_question_contracts.py` |
| Question bank listing and images (`backend/app/services/`) | `admin_question_bank_query_service.py`, `admin_question_image_service.py` |
| Admin HTTP routes (`backend/app/api/v1/endpoints/`) | `admin.py`, `admin_catalog.py`, `admin_question_media.py`, `admin_practice_exams.py` |
| Exam creation (`backend/app/services/`) | `exam_service.py`, with existing question selection repositories |
| Manage Exams (`frontend/src/features/admin/exam-management/`) | `AdminPracticeExamsScreen.tsx`, `usePracticeExamManagement.ts`, `practiceExamDeletionProblem.ts` |
| Question import (`frontend/src/features/admin/question-bank/`) | `QuestionImportScreen.tsx`, `useQuestionImportWorkflow.ts`, `ImportPreviewStep.tsx`, `ImportValidationTable.tsx`, `ImportBatchActions.tsx` |
| Question review (same question-bank directory) | `QuestionReviewActions.tsx`, `QuestionReviewActionDialog.tsx`, `questionReviewActionPolicy.ts`, `questionReviewActionConfig.ts` |

Backend dependency manifests now separate runtime dependencies (`requirements-runtime.txt`) from the development/CI entry point (`requirements.txt`). HTTPX remains a runtime dependency for AI grading; pytest and Ruff are development dependencies. Production frontend uses Next.js standalone output and a non-root Docker runtime.

## 4. Critical invariants: preserve these during changes

- **Authorization:** The API is authoritative; hidden buttons are not access control. Require valid sessions, server-side ownership checks and appropriate roles. Administrators require MFA. Consult [administrator security](administrator-security.md).
- **Exam attempts:** Questions are pinned to historical versions. Preserve the learner lock, attempt ownership, configured exam scope, question mix and feedback/pass-threshold snapshots. Do not change historical results by editing current content. See [exam generation](exam-generation.md) and [exam question mix](JHEP-225-exam-question-mix.md).
- **Recovery:** Preserve expected revision checks and server acknowledgements; a stale revision produces a conflict rather than overwriting a newer answer. Submitted answers remain locked. Save-and-leave is not final submission. See [exam recovery](exam-recovery.md).
- **Question authoring:** Keep the question lock, revision preconditions, allowed review transitions, version isolation, and rubric/answer persistence within the existing transaction boundary. Published versions and existing learner attempts must retain their historical meaning.
- **Auditing:** `app/api/audit_route.py` and `app/services/audit_action_service.py` coordinate the explicitly registered atomic audit actions. Endpoint identity includes module and function name. Do not casually relocate audited handlers or independently commit business work. An uncertain commit must never be reported as a confirmed rollback or generate a fabricated failure event. See [audit log](JHEP-111-audit-log.md).
- **Imports:** Preserve coherent preview state, issue order, duplicate fingerprints, role restrictions, and commit/publish transaction boundaries. See [import specification](question-import/SPECIFICATION-v2.md).
- **Frontend mutations:** Preserve session generation boundaries, operation locks and stale-response guards. Refactoring a controller must not re-enable double submissions or let old responses overwrite a newer session. Conflict recovery should reload authoritative data, not guess a result.
- **AI grading:** Preserve claim and budget reservation commits before provider calls; interrupted claims are not retried by the current worker. Keep provisional feedback separate from final grading. See [worker design](jhep-194-worker.md) and [grading](grading.md).

## 5. Local setup and quality checks

Use a disposable local environment for tests that seed or modify records. Never run seed scripts, integration tests, or load tests against a client database. Review the environment and proxy target before starting. Create `.env` and frontend `.env.local` from the templates only if absent; do not overwrite existing files or commit secrets. Set local credentials and MFA configuration as documented in [configuration](configuration.md).

From the repository root, with Python 3.12 and Node 22 installed:

```bash
docker compose up -d --wait postgres mailpit
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --host 127.0.0.1 --port 8010
```

In a separate terminal at the repository root:

```bash
cd frontend
npm ci
npm run dev -- --port 3030
```

Use `http://localhost:3030` and Mailpit at `http://127.0.0.1:8025`. Confirm the local backend proxy points to port 8010. If a virtual environment already exists, reuse it only if it matches the supported Python version.

### Regression gates

Backend (from `backend/`, with local test environment active):

```bash
python -m pip check
ruff check .
ruff format --check .
pytest -q -rs
```

For the opt-in PostgreSQL integration suite, first provision an isolated local database/container and set its `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` and `POSTGRES_PASSWORD`. Confirm they identify the disposable instance, not your everyday development or production database. Then run:

```bash
RUN_DB_INTEGRATION=1 pytest -q -rs
```

Frontend (from `frontend/`):

```bash
npm ci
npm run lint
npx next typegen
npx tsc --noEmit
npx vitest run
npm run build
npm audit --omit=dev --audit-level=high
```

CI executes backend lint, format and tests, PostgreSQL integration, frontend lint/typecheck/tests/build and Docker image builds. The production npm audit is currently warning-only in CI; triage findings explicitly. Do not confuse skipped database tests with passing integration tests.

### Browser testing

The default Playwright configuration uses one Chromium worker, local API port 8010 and frontend port 3030. Global setup seeds demo exams and a demo administrator; it may reuse existing servers. Stop unrelated servers and confirm the disposable database, local proxy, migrations and `backend/.venv` before running. Never point this suite at deployed services.

```bash
# From frontend/ (install browser OS dependencies as needed)
npx playwright install chromium firefox webkit
npx playwright test --workers=1
```

For targeted multi-engine recovery and administrative exam concurrency QA:

```bash
JHEP_RECOVERY_MATRIX=1 npx playwright test \
  e2e/exam-recovery-final.e2e.ts \
  e2e/admin-practice-exam-concurrency.e2e.ts --workers=1
```

The optional matrix adds scoped Firefox, WebKit and mobile-emulation projects; the Chromium project still runs the selected files. See [auth browser preflight](auth-browser-stabilization.md), [essay acceptance](qa/JHEP-120-essay-acceptance.md), [journal QA](jhep-200-answer-journal-e2e.md), and [AI browser QA](jhep-194-browser-qa.md) for specialized suite setup. Audit UI tests use intercepted API responses (`playwright.audit.config.ts`); they do not establish database authorization. Browser emulation is not actual iOS/macOS Safari or a real mobile-device test. Keep traces and reports private because they can contain test credentials or response data.

## 6. Deployment, operations and troubleshooting

The repository blueprint (`render.yaml`) declares generic web services and a PostgreSQL database. It is not an authoritative inventory of the live Render workspace, actual plans, environment settings or the separately provisioned AI worker. Verify those in the client-owned workspace before release.

- Backend Docker command runs `alembic upgrade head` before starting Uvicorn. Coordinate migrations; the worker must not run them independently.
- Frontend uses runtime `BACKEND_PROXY_TARGET`; normally leave `NEXT_PUBLIC_API_URL` empty. Keep environment-specific redirect URLs, CORS and database configuration correct.
- AI worker command: `python -m scripts.run_short_answer_ai_worker --run`. Follow the deployment runbook for matching activation configuration, restricted worker-only provider credentials and approved usage/spending limits. Do not run a disabled worker as a permanent service; it exits when disabled.
- Keep database, JWT, MFA, email, R2 and provider credentials out of source, browser bundles, logs and tickets. Restrict access by environment and role; rotate any exposed secrets.

| Symptom | First checks |
| --- | --- |
| API unavailable | Render deploy logs, migration result, `/health`, database connectivity |
| Frontend cannot reach API | Runtime proxy target, API health, safe proxy error logs |
| Verification email missing | Startup email transport diagnostic and configured mail provider |
| Image unavailable | Public media URL, referenced object, backend R2 configuration; do not delete objects without verifying references |
| Exam save conflict | Reload server-confirmed revision; preserve any eligible local recovery copy |
| AI feedback unavailable | Approved activation, worker logs, queue/claim state and provider budget; manual grading remains available |
| Audit commit uncertain | Verify the authoritative record and audit log before retrying; do not assume failure |

Operational logging is separate from audit history. Use fixed, actionable messages at appropriate severity. Never log raw exceptions that may contain credentials, SQL parameters, storage keys, tokens or learner answers. Retain broad exception boundaries when necessary for rollback and best-effort cleanup; do not suppress real failures merely to satisfy optional lint rules.

## 7. Release and handoff checklist

- [ ] Merge current `dev` into the cleanup branch and resolve conflicts without losing colleague functionality or styling.
- [ ] Run the full quality gates on the final integrated commit, including PostgreSQL integration and browser QA. Record actual pass/fail/skip counts and any blocked browser engines.
- [ ] Open the cleanup PR against `dev`, obtain review and verify all required CI jobs. Release through a separate `dev` to `main` PR.
- [ ] Validate migrations and smoke-test the deployed dev environment with synthetic data before production release.
- [ ] Confirm client ownership/access for GitHub, Render, PostgreSQL backups, R2, email provider and approved AI provider project. Transfer credentials through approved secure channels, not this document.
- [ ] Verify backup/restore procedures and a compatible rollback plan before onboarding learners. Avoid destructive schema downgrades without review.
- [ ] Validate expected concurrent usage in an isolated production-like environment; document latency, error rates, resource usage and data integrity. Regression tests alone do not establish capacity.
- [ ] Verify real-device/mobile usability, email delivery, administrative MFA, exam creation/sitting/recovery, grading, question import and reporting using approved test accounts.

## 8. Known follow-ups and deliberate non-goals

| Follow-up | Why it matters |
| --- | --- |
| Capacity/load/stress testing | Determine actual safe concurrency and deployment sizing before January onboarding; not established by this cleanup. |
| Multi-instance authentication throttling | Current limiter is process-local. Shared admission/reservation semantics are needed before scaling API workers/instances. |
| Dependency reproducibility | Backend requirements are not fully pinned; introduce a reviewed locking strategy and test upgrades separately. |
| Media commit/refresh failure edge | Verify whether a failed ORM refresh after a successful database commit can incorrectly trigger object cleanup; add fault-injection coverage before altering persistence. |
| Remaining optional complexity findings | Treat as a prioritized maintainability backlog, not a requirement to rewrite every large function. |
| Test environment warnings and versions | Review remaining Starlette/TestClient deprecation and align local Python with CI/production. Do not remove HTTPX just to eliminate a test warning. |
| Operational readiness | Confirm live service plans, backups, alerting and capacity; blueprint and source review cannot establish them. |

These items are not claimed resolved by JHEP-247. Evaluate production-impacting risks before release; track separate work where appropriate. In particular, scaling beyond a single API process needs a shared throttle design, and media integrity deserves targeted verification before relying on image mutation in production.

## 9. Detailed reference index

- [API JSON contract](CONTRACT_API_JSON.md), [question schema](question-schema.md), [configuration](configuration.md)
- [Frontend architecture target](frontend-architecture.md), [administrator security](administrator-security.md), [security review](security-review-2026-11-28.md)
- [Exam generation](exam-generation.md), [integration contract](exam-integration-contract.md), [recovery](exam-recovery.md), [completed review](completed-exam-review.md)
- [Grading](grading.md), [AI worker](jhep-194-worker.md), [AI deployment](jhep-194-render.md)
- [Question import specification](question-import/SPECIFICATION-v2.md), [audit log](JHEP-111-audit-log.md), [bulk import audit](JHEP-111-bulk-import-audit.md)

Keep this guide current when service boundaries, deployment commands or release requirements change. Feature-specific contracts and source code remain the detailed references.
