# Project handover — The Job Hackers Practice Exam Engine

**Repository:** [chingu-voyages/X02-team-01](https://github.com/chingu-voyages/X02-team-01)
**Handover baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Audience:** incoming maintainers and the client/deployment owner
**Status:** application and maintenance guidance are documented; **live deployment facts must be completed by the deployment owner**.

This is the front door. It is written so a new maintainer can run, understand, change, and verify the application without relying on the original team. Live deployment facts are deliberately left to the deployment owner.

> **Secrets rule:** this documentation records variable names, not secret values. Transfer credentials through an approved password manager or the provider's ownership-transfer flow. Never paste secrets into Git, tickets, chat, screenshots, or these documents.

---

## 1. What this system is

JHEP is a certification practice-exam platform.

- **Learners** register, verify email, sign in (with MFA when enrolled), choose a practice exam, sit randomized exams, recover unfinished attempts, submit answers, receive automatic MCQ grading and human/AI-assisted written feedback, and review results and history.
- **Contributors** author and import questions, revise drafts, submit them for review, and grade written answers when explicitly granted permission.
- **Administrators** manage users and roles, review and publish questions, manage practice exams and catalogs, monitor dashboards/reports, and audit sensitive actions. Administrator MFA is mandatory.

The feature-level map is in the [feature inventory](./handover/feature-inventory.md).

---

## 2. Start here

| If you need to… | Read |
|---|---|
| Run the system locally | [Developer onboarding](./handover/developer-onboarding.md) |
| Install on a client-owned Linux server | [Portable deployment](./portable-deployment.md), [external integrations](./docker-integrations.md), [administrator bootstrap and recovery](./docker-recovery.md) |
| Plan hosting costs and interpret tested capacity | [Hosting and costs](./hosting-and-operating-costs.md), [performance summary](./stakeholder-performance-summary.md) |
| Understand how requests, auth, data, and providers connect | [Wiring and integrations](./handover/wiring-and-integrations.md) |
| Make a safe change | [Change cookbook](./handover/change-cookbook.md) |
| Find the code for a feature | [Feature inventory](./handover/feature-inventory.md) and [implementation map](./developer-handoff.md#1-where-to-make-changes) |
| Avoid breaking historical or security-sensitive behavior | [Critical invariants](./developer-handoff.md#3-critical-invariants) |
| Call or change the API | [API reference](./handover/api-reference.md) and [API contract](./CONTRACT_API_JSON.md) |
| Understand the data model | [Architecture and data](./handover/architecture-and-data.md) |
| Operate or verify a deployed environment | [Environments](./handover/environments.md) and [operations runbook](./handover/operations-runbook.md) |
| See current risks and follow-ups | [Known follow-ups](./developer-handoff.md#4-known-follow-ups-and-deliberate-non-goals) |

### Recommended first pass

1. Read this page and the architecture summary below.
2. Follow [developer onboarding](./handover/developer-onboarding.md) until the local stack runs.
3. Complete the first-verification checklist.
4. Read [wiring and integrations](./handover/wiring-and-integrations.md).
5. Make one small change using the [change cookbook](./handover/change-cookbook.md).
6. Run the quality gates before opening a PR.

---

## 3. Architecture at a glance

```mermaid
flowchart LR
    Browser[Browser] --> Web[Next.js 16 App Router]
    Web -->|Same-origin /api/v1 proxy| API[FastAPI API]
    API --> DB[(PostgreSQL 17)]
    API --> R2[Cloudflare R2]
    API --> Mail[Console / Mailpit / SMTP / Resend]
    Browser -->|Public image URLs| R2
    Worker[Optional AI grading worker] --> DB
    Worker --> Provider[OpenAI Responses API]
```

- The browser always calls same-origin `/api/v1/*`. The Next.js server proxies to `BACKEND_PROXY_TARGET` at request time. Do not replace this with a build-time rewrite or `NEXT_PUBLIC_API_URL`.
- FastAPI owns authentication, authorization, exam rules, grading, question lifecycle, import, audit, and persistence.
- The API container runs `alembic upgrade head` before Uvicorn. The AI worker uses the same image with a command override and must **not** run migrations.
- The AI worker is optional, separately deployed, and produces **provisional** feedback only. Manual grading remains authoritative.

Full component, request-flow, ERD, and glossary detail: [architecture and data](./handover/architecture-and-data.md).

---

## 4. Repository map

| Path | Contains |
|---|---|
| `backend/` | FastAPI app, models, services, repositories, schemas, Alembic migrations, scripts, tests |
| `frontend/` | Next.js app, feature modules, shared components, API proxy, Vitest/Playwright suites |
| `docs/` | Product, API, security, feature, and handover documentation |
| `.github/workflows/` | CI, production image publishing, and deployment verification |
| `performance/` | Isolated k6 load/stress scenarios and synthetic seed scripts; never target deployed data |
| `compose.yaml` | Local PostgreSQL 17 + Mailpit only (not the full application stack) |
| `compose.production.yaml`, `proxy/`, `deploy/` | Standalone Docker deployment, HTTPS reverse proxy, configuration template and database recovery helpers |
| `render.yaml` | Generic Render blueprint; **not** proof of the live workspace |
| `.env.example`, `frontend/.env.example` | Local configuration templates (no secrets) |

---

## 5. Local run in brief

```bash
test -f .env || cp .env.example .env
test -f frontend/.env.local || cp frontend/.env.example frontend/.env.local

docker compose up -d --wait postgres mailpit

cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --host 127.0.0.1 --port 8010
```

In a second terminal:

```bash
cd frontend
npm ci
npm run dev -- --port 3030
```

Use `http://localhost:3030`; Mailpit is at `http://127.0.0.1:8025`. The optional AI worker is not started by default. Full setup, seeding, demo accounts, verification, and troubleshooting are in [developer onboarding](./handover/developer-onboarding.md).

---

## 6. Change workflow

1. Find the owning domain in the [feature inventory](./handover/feature-inventory.md).
2. Read the relevant [wiring](./handover/wiring-and-integrations.md) section and the critical invariants.
3. Use the [change cookbook](./handover/change-cookbook.md) for the expected file and test layers.
4. Keep migrations, API contracts, frontend clients, and docs in the same change.
5. Run the quality gates from [developer onboarding](./handover/developer-onboarding.md#8-quality-gates).
6. Open a PR against `dev`; release through a separate `dev` to `main` PR.

Non-negotiable rules:

1. **The API is authoritative.** Hidden UI is not access control.
2. **Preserve history.** Attempts pin question versions; do not rewrite published versions, final grades, audit records, or the AI ledger.
3. **Respect transaction ownership.** Do not independently commit inside an audited or multi-step operation.
4. **Never expose secrets.** No secrets in logs, `NEXT_PUBLIC_*`, screenshots, tickets, or docs.
5. **Do not run seeds, integration tests, or browser suites against deployed data.**

---

## 7. Current status and known gaps

| Area | State at this baseline |
|---|---|
| Application code | Feature-complete for the documented scope on `origin/dev` at `7151880` |
| Automated tests | Initial Chromium suite: 69 passed, 9 failed, 1 did not run; 8 bookmark scenarios passed on targeted rerun, then both image-import scenarios passed with isolated R2. Re-run against the final approved commit. See [portable deployment](./portable-deployment.md#verification-and-release-gates). |
| CI | Backend lint/format/test, PostgreSQL integration, frontend lint/typecheck/test/build, Docker builds |
| Deployment | Standalone Docker stack verified locally (JHEP-250); public HTTPS, live Render inventory, client server and approved release remain to be verified |
| Backups / disaster recovery | Disposable Docker backup/restore drill passed (JHEP-250); provider backups, off-host retention, production restore and RTO/RPO remain TBC |
| Capacity / load | **Local baseline only** — JHEP-249 load/stress/reliability suite is merged; production sizing and multi-worker validation remain open |
| Account ownership transfer | **Open** — GitHub, Render, database, R2, email, AI, and project-board access must be transferred |
| Security | OWASP review, headers, MFA, throttling, session revocation, and audit trails are implemented; see [security review](./security-review-2026-11-28.md) |
| Monitoring / alerting | **Not included** — add provider metrics, alerts, log retention, and worker health checks |

The detailed technical follow-up list is in [developer-handoff](./developer-handoff.md#4-known-follow-ups-and-deliberate-non-goals).

---

## 8. Deployment boundary

This handover explains the **application contract**: what the code expects, how it is wired, and how to verify it locally. It does not claim what the live infrastructure is. The [portable deployment guide](./portable-deployment.md) is the provider-independent installation path; Render remains a separate existing hosting option.

The deployment owner must complete:

- real service names, URLs, regions, plans, and service IDs;
- the actual database, R2 bucket, email provider, AI project, DNS, and TLS;
- backups, restore tests, secret rotation, monitoring, alerting, and billing;
- the deployed commit SHA, worker state, and environment-specific values.

Known repository references are contradictory: `README.md`, `render.yaml`, and `.github/workflows/cd-deployment-status.yml` disagree. Treat them as historical or template evidence until the deployment owner confirms the live workspace. See [environments](./handover/environments.md) and the [operations runbook](./handover/operations-runbook.md).

---

## 9. Account ownership transfer checklist

Complete this before the original team loses access. Record who owns each item and where recovery material is stored; do **not** record secret values.

- [ ] **GitHub** — repository/org ownership, admin access, branch protection, Actions secrets, environments, release history.
- [ ] **Render** — workspace/team ownership, each service, service IDs, regions, plans, auto-deploy settings, deploy history.
- [ ] **PostgreSQL** — provider/plan, connection details, backup retention, restore procedure, operator access.
- [ ] **Cloudflare R2** — account access, bucket(s), public delivery base, scoped tokens, object lifecycle.
- [ ] **Email provider** — account ownership, sender domain/DNS, credentials, delivery/bounce monitoring.
- [ ] **AI provider** — project/key, spending limits, activation approval, retention policy; keep disabled until approved.
- [ ] **Project board** — ownership, workflow, issue history, and ticket mapping.
- [ ] **Domain/DNS/TLS** — registrar, DNS zone, certificates, renewal ownership.
- [ ] **Monitoring/logging** — dashboards, alert recipients, retention/export access.
- [ ] **Password manager** — transfer vault entries for every secret; revoke the old team's access after acceptance.
- [ ] **Documentation** — confirm this handover is current and record the date/owner of the final update.

Acceptance is complete only when the new owner can independently run the application, make and verify a change, and — once the deployment annex is complete — deploy, roll back, restore, sign in as an administrator with MFA, and process a synthetic learner journey.

---

## 10. Documentation index

### Start and change

- [Developer onboarding](./handover/developer-onboarding.md) — setup, run, first verification, quality gates, troubleshooting.
- [Wiring and integrations](./handover/wiring-and-integrations.md) — request path, auth, database, email, R2, AI, audit.
- [Change cookbook](./handover/change-cookbook.md) — common implementation recipes and definition of done.
- [Implementation reference](./developer-handoff.md) — code map, maintenance map, critical invariants, follow-ups.
- [API reference](./handover/api-reference.md) — local docs, OpenAPI snapshot, auth, route groups.

### Understand

- [Architecture and data](./handover/architecture-and-data.md) — components, flows, ERD, entity dictionary, invariants, glossary.
- [Feature inventory](./handover/feature-inventory.md) — feature → tickets → code → docs → tests.
- [API contract](./CONTRACT_API_JSON.md) — route inventory, schemas, error shapes.
- [Question schema](./question-schema.md) · [Exam generation](./exam-generation.md) · [Exam recovery](./exam-recovery.md)
- [Grading](./grading.md) · [AI worker](./jhep-194-worker.md) · [Import specification](./question-import/SPECIFICATION-v2.md)
- [Administrator security](./administrator-security.md) · [Security review](./security-review-2026-11-28.md)
- [Frontend architecture](./frontend-architecture.md) · [Configuration](./configuration.md)

### Operate

- [Environments](./handover/environments.md) — environment matrix, variable inventory, deployment-owner fill-in form.
- [Operations runbook](./handover/operations-runbook.md) — deploy, rollback, backup/restore, rotation, incidents.
- [AI deployment](./jhep-194-render.md) — worker deployment and activation.
- [Performance/concurrency audit](./JHEP-248-performance-concurrency-audit.md) — optimization evidence and remaining production-readiness work.
- [Load/stress/reliability audit](./JHEP-249-performance-reliability-audit.md) — local capacity campaign, request-admission fix, limits, and production recommendations.

---

## 11. Keeping this handover current

Update the relevant document whenever any of the following changes:

- a deployed service, URL, region, plan, service ID, or domain;
- an environment variable, required secret, or provider;
- the release/rollback procedure, migration strategy, or backup policy;
- a major feature, API contract, security control, or known limitation;
- the local setup, test commands, or code map.

Record the update date and commit SHA at the top of the changed document. A handover that is not tied to a commit is only a claim.
