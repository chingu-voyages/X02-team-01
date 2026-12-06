# Implementation reference

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Purpose:** the implementation map and non-negotiable invariants for maintainers.

Start with [developer onboarding](./handover/developer-onboarding.md) to run the system, [wiring and integrations](./handover/wiring-and-integrations.md) to understand connections, and the [change cookbook](./handover/change-cookbook.md) for common tasks.

> **Handover entry point:** [Project handover](HANDOVER.md). Live deployment facts are incomplete until the deployment owner completes [handover/environments.md](handover/environments.md).

---

## 1. Where to make changes

### Backend (`backend/`)

| Location | Responsibility |
| --- | --- |
| `app/main.py` | Application setup, lifespan and error handlers |
| `app/api/v1/endpoints/` | HTTP contracts, route dependencies and request handling |
| `app/api/v1/router.py` | Route-group registration |
| `app/api/deps.py` | Authentication, role and MFA dependencies |
| `app/core/` | Settings, shared security primitives, and request admission control |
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

---

## 2. JHEP-247 maintenance map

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

Backend dependency manifests separate runtime dependencies (`requirements-runtime.txt`) from the development/CI entry point (`requirements.txt`). HTTPX remains a runtime dependency for AI grading; pytest and Ruff are development dependencies. Production frontend uses Next.js standalone output and a non-root Docker runtime.

---

## 3. Critical invariants

- **Authorization:** The API is authoritative; hidden buttons are not access control. Require valid sessions, server-side ownership checks and appropriate roles. Administrators require MFA. Consult [administrator security](administrator-security.md).
- **Exam attempts:** Questions are pinned to historical versions. Preserve the learner lock, attempt ownership, configured exam scope, question mix and feedback/pass-threshold snapshots. Do not change historical results by editing current content. See [exam generation](exam-generation.md) and [exam question mix](JHEP-225-exam-question-mix.md).
- **Recovery:** Preserve expected revision checks and server acknowledgements; a stale revision produces a conflict rather than overwriting a newer answer. Submitted answers remain locked. Save-and-leave is not final submission. See [exam recovery](exam-recovery.md).
- **Question authoring:** Keep the question lock, revision preconditions, allowed review transitions, version isolation, and rubric/answer persistence within the existing transaction boundary. Published versions and existing learner attempts must retain their historical meaning.
- **Auditing:** `app/api/audit_route.py` and `app/services/audit_action_service.py` coordinate the explicitly registered atomic audit actions. Endpoint identity includes module and function name. Do not casually relocate audited handlers or independently commit business work. An uncertain commit must never be reported as a confirmed rollback or generate a fabricated failure event. See [audit log](JHEP-111-audit-log.md).
- **Imports:** Preserve coherent preview state, issue order, duplicate fingerprints, role restrictions, and commit/publish transaction boundaries. See [import specification](question-import/SPECIFICATION-v2.md).
- **Frontend mutations:** Preserve session generation boundaries, operation locks and stale-response guards. Refactoring a controller must not re-enable double submissions or let old responses overwrite a newer session. Conflict recovery should reload authoritative data, not guess a result.
- **AI grading:** Preserve claim and budget reservation commits before provider calls; interrupted claims are not retried by the current worker. Keep provisional feedback separate from final grading. AI eligibility is per short-answer version (`ai_assistance_enabled`), and a non-empty model answer is required for AI even though it is optional for manual grading. See [worker design](jhep-194-worker.md) and [grading](grading.md).

---

## 4. Known follow-ups and deliberate non-goals

| Follow-up | Why it matters |
| --- | --- |
| Production capacity validation | The local JHEP-249 suite is merged, but production-equivalent sizing, multi-worker enablement, and shared throttling still need validation before relying on higher concurrency. |
| Multi-instance authentication throttling | Current limiter is process-local. Shared admission/reservation semantics are needed before scaling API workers/instances. |
| Dependency reproducibility | Backend requirements are not fully pinned; introduce a reviewed locking strategy and test upgrades separately. |
| Media commit/refresh failure edge | Verify whether a failed ORM refresh after a successful database commit can incorrectly trigger object cleanup; add fault-injection coverage before altering persistence. |
| Remaining optional complexity findings | Treat as a prioritized maintainability backlog, not a requirement to rewrite every large function. |
| Test environment warnings and versions | Review remaining Starlette/TestClient deprecation and align local Python with CI/production. Do not remove HTTPX just to eliminate a test warning. |
| Operational readiness | Confirm live service plans, backups, alerting and capacity; blueprint and source review cannot establish them. |

These items are not claimed resolved by JHEP-247. Evaluate production-impacting risks before release; track separate work where appropriate. In particular, scaling beyond a single API process needs a shared throttle design, and media integrity deserves targeted verification before relying on image mutation in production.

---

## 5. Detailed reference index

- [Project handover](HANDOVER.md), [developer onboarding](handover/developer-onboarding.md), [wiring](handover/wiring-and-integrations.md), [change cookbook](handover/change-cookbook.md), [API reference](handover/api-reference.md)
- [Environment matrix](handover/environments.md), [operations runbook](handover/operations-runbook.md), [feature inventory](handover/feature-inventory.md)
- [API JSON contract](CONTRACT_API_JSON.md), [OpenAPI snapshot](openapi.json), [question schema](question-schema.md), [configuration](configuration.md)
- [Frontend architecture target](frontend-architecture.md), [administrator security](administrator-security.md), [security review](security-review-2026-11-28.md)
- [Exam generation](exam-generation.md), [integration contract](exam-integration-contract.md), [recovery](exam-recovery.md), [completed review](completed-exam-review.md)
- [Grading](grading.md), [AI worker](jhep-194-worker.md), [AI deployment](jhep-194-render.md)
- [Performance/concurrency audit](JHEP-248-performance-concurrency-audit.md), [load/stress audit](JHEP-249-performance-reliability-audit.md), [performance runner](../performance/README.md)
- [Question import specification](question-import/SPECIFICATION-v2.md), [audit log](JHEP-111-audit-log.md), [bulk import audit](JHEP-111-bulk-import-audit.md)

Keep this guide current when service boundaries, transaction rules, or critical invariants change. Feature-specific contracts and source code remain the detailed references.
