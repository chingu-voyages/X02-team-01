# Architecture and data model

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Companion documents:** [Developer onboarding](./developer-onboarding.md), [Wiring and integrations](./wiring-and-integrations.md), [Implementation reference](../developer-handoff.md), [API contract](../CONTRACT_API_JSON.md), [Question schema](../question-schema.md), [Configuration](../configuration.md), [Feature inventory](./feature-inventory.md)

This guide explains how the deployed system fits together and how durable data is modelled. It is a map, not a replacement for the source. When code and this document disagree, the code on the current release commit wins; update this document in the same change.

---

## 1. System context

```mermaid
flowchart LR
    subgraph Client
        Browser[Browser]
    end

    subgraph Web tier
        Web[Next.js 16\nReact 19 / TypeScript]
        Proxy[Runtime /api/v1 proxy]
    end

    subgraph API tier
        API[FastAPI\nJWT + RBAC + MFA]
        Worker[Optional AI grading worker]
    end

    subgraph Data and providers
        DB[(PostgreSQL 17)]
        R2[Cloudflare R2\nquestion images]
        Mail[Email transport\nconsole / Mailpit / SMTP / Resend]
        AI[OpenAI Responses API]
    end

    Browser --> Web
    Web --> Proxy
    Proxy --> API
    Browser -->|Public HTTPS image URLs| R2
    API --> DB
    API --> R2
    API --> Mail
    Worker --> DB
    Worker --> AI
```

| Component | Responsibility | Runtime |
|---|---|---|
| Next.js frontend | Screens, routing, session-aware UI, same-origin API proxy | Node 22, standalone Docker image, port 3000 |
| FastAPI backend | HTTP contracts, auth/RBAC, exam and grading rules, imports, audit, persistence | Python 3.12, Uvicorn, Docker image, port 8000 in containers / 8010 locally |
| PostgreSQL | Durable application state | PostgreSQL 17 locally via Compose; managed instance in deployment |
| Cloudflare R2 | Immutable question-image objects and staged import assets | S3-compatible API + public HTTPS delivery base |
| Email transport | Verification and password-reset delivery | `console`, Mailpit, generic SMTP, or Resend API |
| AI worker | Claims committed short-answer evaluations and stores provisional feedback | Separate container using the backend image with a command override |
| GitHub Actions | CI, GHCR image publishing, Render deployment verification | GitHub-hosted runners |

The frontend never embeds the backend URL by default. Browser requests go to the same origin under `/api/v1/*`; the Next.js route handler reads `BACKEND_PROXY_TARGET` per request and forwards to FastAPI. This is deliberate: Render does not pass runtime env vars into Docker builds, so build-time rewrites would be unreliable.

The AI worker is optional and disabled unless explicitly opted in. It is **not** started by the web API and is not tracked by the deployment-status workflow.

All `/api/v1` routes also pass through a process-local async admission limit in `backend/app/core/request_admission.py`. Slots are derived from the database pool and capped at 20 per runtime; after five seconds of waiting the API returns `503` with `{"code":"SERVER_BUSY",...}` and `Retry-After: 1`. This protects the connection pool but is not a distributed rate limit.

---

## 2. Runtime topology

### Local development

```text
Browser :3030
   │
   ▼
Next.js dev server ── same-origin /api/v1 proxy ──► FastAPI :8010
                                                      │
                          ┌───────────────────────────┼───────────────────────────┐
                          ▼                           ▼                           ▼
                 PostgreSQL :5432              Mailpit :1025 / UI :8025      R2 (optional)
```

`compose.yaml` starts only PostgreSQL and Mailpit. FastAPI and Next.js run on the host. The backend reads `<repo>/.env`; the frontend reads `frontend/.env.local`.

### Deployed

The intended shape is two Render Docker web services (frontend and backend), a managed PostgreSQL database, and optionally one background worker. The exact live workspace is unknown at this baseline; see [environments](./environments.md).

- Frontend container: Next.js standalone `server.js`, non-root user.
- Backend container: `alembic upgrade head` then Uvicorn. Only the API service should run this command.
- Worker container: `python -m scripts.run_short_answer_ai_worker --run`, same image, **no migrations**.
- `cd-publish.yml` builds and pushes `frontend`/`backend` images to GHCR from `main`. Confirm whether live Render services consume those images or build from the repository.
- `cd-deployment-status.yml` does not deploy; it verifies Render service state through the Render API and reports GitHub deployments for Jira.

---

## 3. Request and workflow flows

### 3.1 Authentication and session lifecycle

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js proxy
    participant A as FastAPI
    participant D as PostgreSQL

    B->>N: POST /api/v1/auth/login
    N->>A: Forward JSON
    A->>D: Load user, verify password, check throttle
    alt MFA enrolled
        A-->>B: MFA challenge token
        B->>A: POST /api/v1/auth/mfa/verify
        A->>D: Verify TOTP/recovery code, issue access token
    else Admin without MFA
        A-->>B: Enrollment-only token
    else Normal login
        A->>D: Issue session-validity claims
        A-->>B: Access token
    end
    B->>N: Authorized /api/v1 request
    N->>A: Bearer token
    A->>D: Re-check user, role, sessions_invalid_before
    A-->>B: Response
```

Key rules:

- JWT `HS256`; learner/full sessions default to 12 hours, generic access tokens to 30 minutes.
- Administrator MFA is mandatory. An unenrolled administrator gets a 15-minute enrollment-only token and no administrative access.
- Protected requests re-check the account and `sessions_invalid_before`. Password reset, confirmed MFA enrollment, and administrator promotion revoke older sessions.
- Logout is stateless: the client discards the token. Logout alone is not a server-side global revocation.
- Throttling is shared by login, MFA verify, registration, resend and forgot-password, but it is **process-local** (see risks).
- `/api/v1/auth/*` validation errors use `{"code","message"}`; other routes keep the standard FastAPI shape.

### 3.2 Exam generation, sitting, recovery and submission

```mermaid
sequenceDiagram
    participant L as Learner
    participant W as Next.js
    participant A as FastAPI
    participant D as PostgreSQL

    L->>W: Choose certification/practice exam
    W->>A: Create/start attempt
    A->>D: Lock learner, check active attempt, select eligible published versions
    A->>D: Insert attempt + pinned attempt-question rows atomically
    A-->>L: Attempt with versions and snapshots
    L->>A: Autosave answer (expected revision)
    A->>D: Compare revision, save response, increment revision
    A-->>L: Server-confirmed revision
    L->>A: Submit question / final submission
    A->>D: Lock, grade MCQs, persist responses/grades/result atomically
    A-->>L: Result, pass/fail, review availability
```

Invariants:

- An attempt pins `question_id` + `question_version_id` per position. Later edits to the question must not change the historical attempt.
- One active attempt per learner/certification/practice-exam scope; concurrency is serialized.
- `recovery_revision` is an optimistic concurrency token. A stale autosave must get a conflict, not overwrite newer data.
- Submitted answers remain locked; save-and-leave is not final submission.
- `exam_attempts` snapshots exam name, certification name, pass threshold and feedback mode at creation. Results use the snapshot, not current configuration.
- MCQ grading is automatic. Written responses remain ungraded until an authorized reviewer (or provisional AI assistance) acts.

### 3.3 Manual grading

1. A reviewer with `grade_short_answers` / `grade_essays` opens the manual-grading queue.
2. The service loads the attempt's pinned version, rubric criteria, model answer and existing grade.
3. The reviewer records points per criterion and feedback in one transaction.
4. `exam_question_grades` is upserted; `manual_grade_history` appends `graded` or `revised`.
5. The attempt result and pass/fail are recalculated atomically from persisted grades.
6. Permission checks are re-evaluated server-side; a permission change during grading cannot silently authorize the write.

### 3.4 Question authoring, review and publication

```text
Draft version
   │ submit
   ▼
Pending review ── approve ──► Published (eligible for exam selection)
   │     │
   │     └─ return with note ──► Draft/returned (contributor revises)
   └─ reject / withdraw

Published version ──► unpublish/retire (controls new selection; existing attempts stay pinned)
```

- Questions own an append-only version history. Review and publication are separate status fields.
- Review actions require the expected revision and an allowed role; stale revisions conflict.
- Editing a draft creates/persists a new revision; published content used by attempts retains historical meaning.
- Images are version-scoped, stored in R2, and referenced by immutable object keys.
- Bulk import stages batches/rows/assets first, validates, then commits/publishes atomically. Duplicate fingerprints and issue ordering are preserved.

### 3.5 AI short-answer evaluation (optional, provisional)

```text
Final written answer committed
   │
   ▼
API creates/updates evaluation + budget reservation (if enabled)
   │
   ▼
Worker claims one evaluation under advisory lock
   │  commit claim + reserve budget BEFORE provider call
   ▼
OpenAI Responses API (15s timeout, bounded output/response size)
   │
   ▼
Persist provisional score/criterion points/feedback, or needs_manual_review
   │
   ▼
Manual grading remains authoritative; AI never issues a final grade
```

- Activation requires matching `AI_SHORT_ANSWER_ENABLED=true` and `AI_SHORT_ANSWER_START_AT` on API and worker.
- A short-answer version is eligible only when `ai_assistance_enabled=true`, it is approved, and its model answer is non-empty. The model answer is optional for manual grading but required for AI evaluation.
- `OPENAI_API_KEY` belongs on the worker only; use a restricted key with its own spending limit.
- An interrupted claim is not automatically retried by the current worker; manual grading remains available.
- AI data lives in `short_answer_ai_evaluations` (and dispatch/budget ledger in `short_answer_ai_dispatches`), separate from `exam_question_grades`.
- Do not delete the spending ledger or downgrade AI migrations as a rollback.

### 3.6 Audit logging

- `AuditLogEvent` stores action, actor, target type/id, outcome, result code and timestamp.
- Audited handlers are registered explicitly; endpoint identity includes module and function name. Moving an audited handler can change its identity, so do not relocate them casually.
- Audit writes are coordinated with business transactions. An uncertain commit must be verified before retrying; never fabricate a success or failure event.
- Specialized audit tables cover role changes, permission changes, and manual-grade history.

### 3.7 Email delivery

- Transports: `console` (default, logs link), `mailpit` (local SMTP catcher), `smtp` (any external SMTP), `resend` (HTTPS API).
- Startup logs an actionable diagnostic if the chosen transport is misconfigured, but registration still succeeds if a send fails.
- Verification/reset links redirect to `FRONTEND_BASE_URL`. Only `ENVIRONMENT=local` exposes interactive API docs.

---

## 4. Frontend route map

| Area | Routes |
|---|---|
| Public/auth | `/landing`, `/login`, `/register`, `/forgot-password`, `/reset-password` |
| Learner | `/categories`, `/exams/[attemptId]`, `/exams/[attemptId]/results`, `/exams/[attemptId]/review`, `/exams/[attemptId]/review/questions/[questionVersionId]`, `/history`, `/journal`, `/access` |
| Account | `/account/security` |
| Administration | `/admin`, `/admin/users`, `/admin/catalog`, `/admin/questions`, `/admin/questions/new`, `/admin/questions/[questionId]`, `/admin/questions/[questionId]/edit`, `/admin/questions/import`, `/admin/manual-grading`, `/admin/manual-grading/[attemptId]/[questionVersionId]`, `/admin/practice-exams`, `/admin/reports/exam-performance`, `/admin/reports/question-performance`, `/admin/audit-log` |
| Internal | `/api/v1/[...path]` proxy, `/dev-results` (development aid) |

Frontend feature modules live under `frontend/src/features/`; the larger admin domains are `admin/question-bank`, `admin/manual-grading`, `admin/reports`, `admin/dashboard`, `admin/user-management`, `admin/catalog`, `admin/exam-management`, and `admin/admin-audit`.

The frontend architecture guide describes a longer-term target structure; not every proposed move is implemented. Avoid large directory moves during release preparation.

---

## 5. Backend module map

| Location | Responsibility |
|---|---|
| `backend/app/main.py` | App instance, lifespan, error handlers, security headers, docs gating, `/health` |
| `backend/app/api/v1/router.py` | Mounts auth, categories, questions, exams, review, admin, audit, grading, imports, dashboard, journal, AI feedback |
| `backend/app/api/v1/endpoints/` | HTTP contracts and dependencies |
| `backend/app/api/deps.py` | Current-user, role and permission dependencies |
| `backend/app/core/` | Settings, JWT/password/MFA primitives, roles, request admission |
| `backend/app/db/session.py` | Engine/session factory with pool pre-ping and configurable limits |
| `backend/app/models/` | SQLModel tables (see ERD) |
| `backend/app/schemas/` | Request/response validation |
| `backend/app/services/` | Business rules, transactions, auth, grading, imports, AI, audit |
| `backend/app/repositories/` | Query/selection abstractions where present |
| `backend/alembic/` | Versioned migrations |
| `backend/scripts/` | Local seeding/QA utilities and AI worker entry point |
| `backend/tests/` | Unit, API, transaction and PostgreSQL integration tests |

Keep HTTP concerns in endpoints, business rules in services, and queries in the existing service/repository layer. Do not add layers merely to satisfy a folder convention.

---

## 6. Data model

### 6.1 Entity-relationship overview

Solid relationships below reflect declared foreign keys. Some historical references are intentionally logical (no FK) so attempts/imports can retain meaning after content changes; those are noted in the dictionary.

```mermaid
erDiagram
    USERS ||--o{ EMAIL_VERIFICATION_TOKENS : owns
    USERS ||--o{ PASSWORD_RESET_TOKENS : owns
    USERS ||--o{ MFA_LOGIN_CHALLENGES : owns
    USERS ||--o{ MFA_RECOVERY_CODES : owns
    USERS ||--o{ QUESTIONS : creates
    USERS ||--o{ QUESTION_VERSIONS : submits
    USERS ||--o{ EXAM_ATTEMPTS : takes
    USERS ||--o{ EXAM_QUESTION_GRADES : grades
    USERS ||--o{ MANUAL_GRADE_HISTORY : grades
    USERS ||--o{ QUESTION_IMPORT_BATCHES : uploads
    USERS ||--o{ ROLE_CHANGE_AUDIT : actor_or_target
    USERS ||--o{ PERMISSION_CHANGE_AUDIT : actor_or_target

    CERTIFICATIONS ||--o{ CATEGORIES : contains
    CERTIFICATIONS ||--o{ QUESTIONS : contains
    CERTIFICATIONS ||--o{ PRACTICE_EXAMS : contains
    CERTIFICATIONS ||--o{ EXAM_ATTEMPTS : scopes

    QUESTIONS ||--o{ QUESTION_VERSIONS : versions
    QUESTION_VERSIONS ||--o{ ANSWER_OPTIONS : has
    QUESTION_VERSIONS ||--o{ RUBRIC_CRITERIA : has
    QUESTION_VERSIONS ||--o| TEXT_ANSWER_KEYS : has
    QUESTION_VERSIONS ||--o{ QUESTION_IMAGES : has

    EXAM_ATTEMPTS ||--o{ EXAM_ATTEMPT_QUESTIONS : pins
    EXAM_ATTEMPTS ||--o{ EXAM_RESPONSES : records
    EXAM_ATTEMPTS ||--o{ EXAM_QUESTION_GRADES : grades
    EXAM_ATTEMPTS ||--o| EXAM_RESULTS : produces
    EXAM_ATTEMPTS ||--o{ MANUAL_GRADE_HISTORY : history
    EXAM_ATTEMPTS ||--o{ SAVED_QUESTIONS : saves

    QUESTION_IMPORT_BATCHES ||--o{ QUESTION_IMPORT_ROWS : stages
    QUESTION_IMPORT_BATCHES ||--o{ QUESTION_IMPORT_ASSETS : stages
    QUESTION_IMPORT_ROWS }o--o| QUESTIONS : creates_or_matches
    QUESTION_IMPORT_ROWS }o--o| QUESTION_VERSIONS : creates
    QUESTION_IMPORT_ROWS }o--o| QUESTION_IMPORT_ASSETS : uses

    EXAM_ATTEMPTS ||--o{ SHORT_ANSWER_AI_EVALUATIONS : provisional
    EXAM_ATTEMPTS ||--o{ SHORT_ANSWER_AI_DISPATCHES : budget
```

### 6.2 Entity dictionary

| Table | Purpose | Key fields / relationships |
|---|---|---|
| `users` | Every account | UUID, unique email, password hash, role (`learner`/`contributor`/`administrator`), verification, `sessions_invalid_before`, encrypted TOTP secret, MFA enrollment time, grading permissions |
| `email_verification_tokens` | Verification challenges | `user_id`, unique token hash, expiry, used time |
| `password_reset_tokens` | Reset challenges | `user_id`, unique token hash, expiry, used time |
| `mfa_login_challenges` | Short-lived MFA sign-in state | `user_id`, failed attempts, consumed, expiry |
| `mfa_recovery_codes` | Single-use recovery codes | `user_id`, unique code hash, used time |
| `certifications` | Top-level exam subject | unique code, passing threshold, feedback mode, publication flag |
| `categories` | Grouping within a certification | `certification_id`, name, publication flag |
| `questions` | Question identity and ownership | `certification_id`, logical `category_id`, difficulty, `created_by_id` |
| `question_versions` | Immutable-ish content revision | `question_id`, version number, text/type, review status, publication status, flag, short-answer `ai_assistance_enabled`, submitted/reviewed users and notes |
| `answer_options` | MCQ choices | `question_version_id`, text, correct flag, position |
| `text_answer_keys` | Written-answer model answer | `question_version_id`, optional expected answer (required for AI, optional for manual grading), max points, criteria markdown |
| `rubric_criteria` | Per-version scoring rubric | `question_version_id`, position, name, points |
| `question_images` | Version-scoped media metadata | `question_version_id`, private `storage_key`, alt text, media type, position |
| `practice_exams` | Configurable exam definition | `certification_id`, logical `category_id`, question/short-answer/essay counts, status |
| `exam_attempts` | One learner sitting | `user_id`, `certification_id`, logical `practice_exam_id`, name snapshots, status, counts, threshold/feedback snapshots, position, `recovery_revision`, timestamps |
| `exam_attempt_questions` | Pinned question list | `attempt_id`, logical `question_id` + `question_version_id`, position, flag |
| `exam_responses` | Answer state per pinned question | `attempt_id`, logical ids/position, selected option IDs (JSONB), text, submitted/correct/graded metadata |
| `exam_question_grades` | Current grade per written question | `attempt_id`, logical ids, outcome, points, max points, grader, feedback, timestamp |
| `exam_results` | Attempt-level result | `attempt_id`, points, score, threshold snapshot, pass flag, graded time |
| `manual_grade_history` | Append-only grading revisions | `attempt_id`, logical ids, grader, action (`graded`/`revised`), score, feedback |
| `saved_questions` | Learner-saved attempt question | logical `attempt_question_id`, saved time |
| `audit_log_events` | General administrative audit | action, actor, target type/id, outcome, result code, occurrence time |
| `role_change_audit` | Role promotion/revocation history | actor, target, action, role before/after, note |
| `permission_change_audit` | Grading-permission history | actor, target, permission, action, previous/new value |
| `question_import_batches` | Import job | uploader, filename/hash/type, template version, status, row counts, failure message |
| `question_import_rows` | Staged row | batch, row number, raw/normalized payload, issues, status, fingerprint, matched/created question/version/asset |
| `question_import_assets` | Staged image asset | batch, filename, size/hash/type, temporary storage key, status |
| `short_answer_ai_evaluations` | Provisional AI output | composite attempt/version key, rubric snapshot, status, input digest, provider/model/prompt, provisional points/feedback, claim token, timestamps |
| `short_answer_ai_dispatches` | AI budget/dispatch ledger | composite attempt/version key, learner, dispatch time, reserved micro-USD |

### 6.3 Logical references

These are deliberately not database foreign keys, usually to preserve historical or staged state:

- `questions.category_id`, `practice_exams.category_id` — category-scoped selection metadata.
- `exam_attempts.practice_exam_id` — the definition may change or be unpublished; the attempt keeps snapshots.
- `exam_attempt_questions.question_id` / `question_version_id`, `exam_responses.*`, `exam_question_grades.*`, `manual_grade_history.*`, `saved_questions.attempt_question_id` — pinned attempt history.
- `audit_log_events.actor_id` / `target_id` — audit records must survive account changes.
- `short_answer_ai_evaluations.*` / `short_answer_ai_dispatches.*` — operational/AI ledger isolation.

Do not add cascading FKs to these without analysing historical retention and audit requirements.

---

## 7. Data invariants to preserve

1. **Pinned attempts.** A learner attempt resolves to specific question versions. Editing current content must not rewrite a historical attempt, review, grade or result.
2. **Snapshots.** Attempt name, threshold and feedback mode snapshots control that attempt's behaviour and results, even if the certification/practice exam changes later.
3. **Optimistic concurrency.** Autosave uses `recovery_revision`; admin/question review and exam configuration use their own expected-state checks. Stale writes conflict rather than overwrite.
4. **Atomic outcomes.** Final exam submission, grading recalculation, import commit, audit registration, and promotion/revocation are transaction-coordinated. Partial success must not be reported as success.
5. **Manual grade history is append-only.** Corrections add a `revised` row; they do not erase the prior grade record.
6. **AI is separate and provisional.** A short-answer version must opt in with `ai_assistance_enabled`; AI feedback lives in its own tables and never mutates final grades. A non-empty model answer is required for AI but optional for manual grading. Provider claim/reservation commits before the call.
7. **Images are immutable objects.** Replacement creates a new key; delete only when no stored row references the object. Never expose raw storage keys in API responses.
8. **Audit integrity.** An uncertain commit must be verified before retry; do not generate fabricated outcomes.
9. **Import staging.** Preview state, issue order, duplicate fingerprints, and commit/publish boundaries are part of the contract.
10. **Session revocation.** `sessions_invalid_before` is the server-side cutoff; logout alone is not global revocation.

---

## 8. Data lifecycle, privacy and retention

The repository does **not** define a complete retention/deletion policy. Before accepting ownership, the receiving owner must agree and document:

- Retention of accounts, attempts, responses, grades, audit events, import batches and AI evaluations.
- Whether learner deletion/anonymisation is required and how it interacts with historical results and audit trails.
- R2 object retention and deletion for replaced/unreferenced question images.
- Email-provider retention/bounce handling.
- AI provider data handling, opt-in policy, retention and spending limits; keep AI disabled until approved.
- Database backup retention, encryption at rest/in transit, and restore testing.
- Log retention and whether logs can contain learner data (they must not contain secrets or raw answers).

Treat this as a client/legal decision, not an implementation default.

---

## 9. Glossary

| Term | Meaning |
|---|---|
| Attempt | One learner sitting of a practice exam, including pinned questions, responses, grades and result |
| Pinned version | The `question_version_id` selected when the attempt was generated; historical source of truth |
| Recovery revision | Optimistic concurrency counter used by autosave/recovery |
| MCQ | Multiple-choice question; graded automatically |
| Short answer / essay | Written question types requiring manual/provisional evaluation |
| Rubric criterion | A named, point-valued component of a written-answer rubric |
| Provisional AI feedback | Non-final, independently stored evaluation produced by the optional worker |
| Manual grading | Authorized reviewer scoring written answers; authoritative final grade |
| Published version | Question version eligible for new exam selection |
| Canonical/role | `learner`, `contributor`, `administrator` |
| Grading permission | Per-contributor `grade_short_answers` / `grade_essays` flags |
| Audit action | Explicitly registered business action recorded with actor/target/outcome |
| Import batch | Staged XLSX import with rows and optional image assets, committed atomically |
| R2 | Cloudflare object storage used for question images |
| GHCR | GitHub Container Registry; production images published from `main` |

---

## 10. Architecture constraints and known risks

| Constraint | Consequence |
|---|---|
| Auth throttle is in-process | Multiple API instances need a shared store before scaling |
| API container auto-runs migrations | Scale carefully; avoid concurrent migration attempts; worker must not run them |
| `/health` does not query dependencies | A healthy response is not proof of DB/R2/email/MFA readiness |
| Email send is best-effort per request | Registration succeeds even when delivery fails; check startup diagnostics/provider logs |
| R2 write config is optional | Image/import operations return 503 when not configured; read-only environments still run |
| AI activation is explicit | A disabled worker exits; do not keep a disabled worker as a permanent service |
| Worker does not retry interrupted claims | Manual grading must remain available; investigate stale claims |
| Next.js CSP allows `'unsafe-inline'` scripts | Documented exception for App Router bootstrap; nonce-based CSP is future hardening |
| Auth proxy timeout is 75s | Cold starts may still exceed the browser/UI deadline; monitor |
| Historical FK-less references | Cleanup/deletion requires application-level checks, not simple cascades |
| No shared cache/session store | All state is in PostgreSQL; plan connection budget per process |

---

## 11. Where to go next

- Run and verify locally: [Developer onboarding](./developer-onboarding.md).
- Request, auth and integration wiring: [Wiring and integrations](./wiring-and-integrations.md).
- Code map, change recipes and invariants: [Implementation reference](../developer-handoff.md) and [change cookbook](./change-cookbook.md).
- Exact routes and payloads: [API contract](../CONTRACT_API_JSON.md).
- Exam generation rules: [Exam generation](../exam-generation.md), [question mix](../JHEP-225-exam-question-mix.md).
- Recovery and review: [Exam recovery](../exam-recovery.md), [completed review](../completed-exam-review.md), [individual review](../individual-question-review.md).
- Grading and AI: [Grading](../grading.md), [AI worker](../jhep-194-worker.md), [AI deployment](../jhep-194-render.md).
- Import contract: [Import specification v2](../question-import/SPECIFICATION-v2.md).
- Audit: [Audit log](../JHEP-111-audit-log.md).
- Security: [Administrator security](../administrator-security.md), [security review](../security-review-2026-11-28.md).
