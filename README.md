# The Job Hackers — Practice Exam Engine

[![Backend CI](https://github.com/chingu-voyages/X02-team-01/actions/workflows/ci-backend.yml/badge.svg)](https://github.com/chingu-voyages/X02-team-01/actions/workflows/ci-backend.yml)
[![Frontend CI](https://github.com/chingu-voyages/X02-team-01/actions/workflows/ci-frontend.yml/badge.svg)](https://github.com/chingu-voyages/X02-team-01/actions/workflows/ci-frontend.yml)
[![Docker CI](https://github.com/chingu-voyages/X02-team-01/actions/workflows/ci-docker.yml/badge.svg)](https://github.com/chingu-voyages/X02-team-01/actions/workflows/ci-docker.yml)

A certification **practice-exam platform** where learners prepare with randomized
question sets, receive automatically and human-graded feedback, and track their
past performance — while administrators manage the full question lifecycle:
authoring → review → publication → reporting.

Built by a **Chingu Voyage XP** team for The Job Hackers.

🌐 **Live (dev deployment):** [https://jhep-frontend-dev.onrender.com](https://jhep-frontend-dev.onrender.com)
— this is the historically published development URL. Confirm the current workspace and
production URL in the [handover environments guide](./docs/handover/environments.md) before relying on it.

---

## Features

### Learner journey
- **Account security** — registration with email verification, password
  policy, secure login, mandatory administrator MFA (TOTP + single-use
  recovery codes), throttled authentication
- **Exam selection & sitting** — randomized practice exams per
  certification, autosaved progress with durable recovery, per-question
  submission, question flagging, configurable question mixes
- **Feedback** — automatic multiple-choice grading; short-answer and essay
  responses graded by authorized reviewers against markdown-defined
  model answers and versioned rubrics; immediate / deferred feedback modes
- **Results** — pass/fail against a per-attempt pass threshold, per-question
  review with the pinned historical version, attempt history

### Grading & content operations
- **Automatic MCQ grading** with strict multi-select matching and answer keys
- **Manual grading console** — authorized reviewers grade written responses
  with rubric criteria, revision history preserved, results recalculated
  the moment grading completes
- **Question bank** — draft → submit → review → publish lifecycle,
  versioned revisions (historical attempts are never rewritten), markdown
  model answers + scoring rubrics, image support via Cloudflare R2,
  bulk import

### Administration & reporting
- **Admin dashboard** — activity KPIs, pending-review attention panel,
  completed-attempts-by-exam table, period/exam filters
- **Reports** — Exam Performance (scores & pass rates per exam) and
  Question Performance (correct-answer rates per question version)
- **Operations** — users & roles, contributor grading permissions with
  audit trail, administrator audit log, practice-exam management

### Security
- Mandatory MFA for administrators, database-backed session validation
- Rate-limited authentication (login / MFA / registration / resend)
- Security response headers, environment-gated API docs
- OWASP Top 10 review performed; see
  [docs/security-review-2026-11-28.md](./docs/security-review-2026-11-28.md)
- LLM-based AI grading assistance is in active review (labelled
  *provisional, never a final grade* by design)

---

## Architecture

```text
                        ┌──────────────────────────────┐
        Browser  ──────►│  Next.js 16 (App Router)     │
                        │  React 19 · TypeScript       │
                        │  Tailwind v4 + Innovator DS  │
                        └──────────┬───────────────────┘
                                   │ same-origin /api/v1 proxy
                                   ▼
                        ┌──────────────────────────────┐
                        │  FastAPI (Python)            │
                        │  JWT sessions · TOTP MFA     │
                        │  throttled auth · RBAC       │
                        └───────┬──────────┬───────────┘
                                │          │
                    ┌───────────▼──┐   ┌───▼──────────────┐
                    │  PostgreSQL  │   │  Cloudflare R2   │
                    │  SQLModel +  │   │  question images │
                    │  Alembic     │   └──────────────────┘
                    └──────────────┘
                                │
                    ┌───────────▼──────────────┐
                    │  Email delivery (SMTP /  │
                    │  console / mailpit)      │
                    └──────────────────────────┘
```

Key flows:

- **Authentication:** password login → MFA challenge (mandatory for
  admins) → database-validated session; throttled per account and IP
- **Exam lifecycle:** category/practice-exam selection → attempt pinned to
  immutable question versions → per-question submit → final submission →
  automatic grading → results
- **Grading lifecycle:** written responses stay `ungraded` until an
  authorized reviewer records a final grade against the pinned version's
  rubric; results and pass/fail recalculate atomically
- **Reporting:** read-only aggregates over completed attempts with shared
  UTC period/exam filters

---

## Tech stack

| Layer | Technologies |
|---|---|
| Backend | Python, FastAPI, SQLModel / SQLAlchemy, Alembic, PyJWT, `pwdlib` (argon2), `boto3` (R2), `httpx` |
| Database | PostgreSQL (with migrations and transactional tests) |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Innovator Design System (shadcn), `react-markdown` (sanitized preview) |
| Testing | pytest (backend — 1,500+ tests incl. transactional DB integration), Vitest + Testing Library (frontend), Playwright (E2E, desktop + mobile) |
| Quality | ruff (lint + format), eslint, tsc strict |
| Infrastructure | Render (Docker: dev + production services), GitHub Actions CI/CD, Cloudflare R2 |

---

## Getting started

Copy the env templates and fill in local values — `.env` is gitignored, never
commit it:

```bash
cp .env.example .env
cp frontend/.env.example frontend/.env.local
```

See [docs/configuration.md](./docs/configuration.md) for the full variable
reference, container notes, and secrets rules.

See [Administrator security and onboarding](./docs/administrator-security.md)
for mandatory MFA, secure promotion, local administrator setup and release
prerequisites.

Run the backend and frontend locally:

```bash
# backend (from backend/)
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8010

# frontend (from frontend/)
npm install
npm run dev -- --port 3030
```

---

## Project structure

```text
backend/    FastAPI application, services, models, migrations, tests
frontend/   Next.js app, features, components, e2e suites
docs/       Product, API-contract, configuration and feature documents
render.yaml  Render blueprint/template — verify against the live workspace
```

---

## Documentation

Curated starting points — the full index lives in [docs/](./docs):

- [Project handover](./docs/HANDOVER.md) — start here for running, changing and verifying the system
- [Developer onboarding](./docs/handover/developer-onboarding.md) — local setup, first verification, quality gates and troubleshooting
- [Wiring and integrations](./docs/handover/wiring-and-integrations.md) — request path, auth, database, email, R2, AI and audit
- [Change cookbook](./docs/handover/change-cookbook.md) — common implementation recipes and definition of done
- [Implementation reference](./docs/developer-handoff.md) — code map, critical invariants and known follow-ups
- [API reference](./docs/handover/api-reference.md) — OpenAPI snapshot, auth and route groups
- [API contract](./docs/CONTRACT_API_JSON.md) — route inventory, schemas and error shapes
- [Handover environments](./docs/handover/environments.md) — deployment facts, variables and verification
- [Operations runbook](./docs/handover/operations-runbook.md) — deploy, rollback, backup/restore, rotation and incidents
- [Feature inventory](./docs/handover/feature-inventory.md) — features mapped to tickets, code, docs and tests
- [Configuration reference](./docs/configuration.md) — all env variables
- [Grading](./docs/grading.md) — scoring, feedback modes, rubrics
- [Frontend architecture](./docs/frontend-architecture.md)
- [Administrator security](./docs/administrator-security.md)
- [Security review](./docs/security-review-2026-11-28.md) — OWASP Top 10 test record
- [Exam generation](./docs/exam-generation.md) ·
  [Recovery](./docs/exam-recovery.md) ·
  [Audit log](./docs/JHEP-111-audit-log.md)

---

## Testing

```bash
# backend — fast suite (from backend/)
pytest -q

# backend — transactional PostgreSQL integration suite (disposable DB only)
RUN_DB_INTEGRATION=1 pytest -q

# frontend — unit + integration (from frontend/)
npx vitest run

# frontend — end-to-end
npx playwright test
```

CI runs the full matrix on every pull request: backend lint/format/tests
plus the PostgreSQL integration job, frontend lint/typecheck/tests/build,
and Docker image builds.

---

## Branching and releases

Two long-lived branches:

- `dev` — integration branch. All feature PRs target this branch.
- `main` — production. Only receives release PRs from `dev`.

```text
feature/*  --PR-->  dev  --release PR-->  main  --CD--> production
```

- Open feature PRs against `dev`, never `main`.
- Before opening or updating a PR, merge `dev` into your branch and re-run tests.
- Release by opening a PR from `dev` to `main` and merging with a squash merge.
- Hotfix from `main`: branch from `main`, PR back to `main`, then merge `main`
  into `dev` so the fix is not lost.
- Do not push directly to `dev` or `main`; both are protected and require a PR.
- `cd-publish.yml` builds production images only from `main`.

---

## Deployment

The repository is set up for Render to host Docker services for the web
app, API, PostgreSQL and the optional AI worker, with GitHub Actions
providing CI/CD. The checked-in
[render.yaml](./render.yaml) is a **template**, not proof of the live
workspace; service names, URLs, IDs and plans must be verified by the
deployment owner. Start with the [handover environments guide](./docs/handover/environments.md)
and use the [operations runbook](./docs/handover/operations-runbook.md)
for deploy, rollback and incident procedures.

`cd-publish.yml` builds production images only from `main`, and
`cd-deployment-status.yml` verifies live Render deployments and reports
them to the team board. That workflow contains hard-coded service IDs/URLs
which may be stale if the workspace moved.

---

## Security

- **Administrator MFA is mandatory** — enrollment prompt at first sign-in,
  TOTP second factor, single-use recovery codes, database-backed session
  revocation ([docs/administrator-security.md](./docs/administrator-security.md))
- **Throttled authentication** across login, MFA, registration and
  email flows with escalating cooldowns
- **Standard security headers** on API responses; interactive API docs
  enabled only in local development
- **OWASP Top 10 security review** performed with findings and remediation
  tracked in [docs/security-review-2026-11-28.md](./docs/security-review-2026-11-28.md)
- Prompt-injection-hardened, spend-limited LLM assistance is in review —
  AI output is always labelled provisional and never counts as a final grade

---

## Team

| Name | Role | GitHub | LinkedIn |
|---|---|---|---|
| Yangchen Dema | Scrum Master | [@dema66](https://github.com/dema66) | [Yangchen Dema](https://www.linkedin.com/in/yangchendema/?isSelfProfile=true) |
| Lilla Tóth | Developer | [@Lilla-ctrl](https://github.com/Lilla-ctrl) | [Lilla Tóth](https://www.linkedin.com/in/lillatoth216/) |
| John Ezekiel | Developer | [@Sirius1616](https://github.com/Sirius1616) | [John Ezekiel](https://www.linkedin.com/in/john-ezekiel-dev/) |
| Juan Guzman | Developer | [@Pi-face](https://github.com/Pi-face) | [Juan Guzman](https://www.linkedin.com/in/juan-guzman-24536643b/) |
| Elizabeth Aferi | Product Owner & Product Designer | [@eaferi](https://github.com/eaferi) | [Elizabeth Aferi](https://linkedin.com/in/elizabeth-aferi) |

---

Built with ❤️ as part of [Chingu](https://chingu.io) Voyage XP for
The Job Hackers.
