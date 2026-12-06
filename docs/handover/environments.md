# Environments and configuration

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Status:** local environment is documented; **development/production live facts are incomplete**. The deployment owner must complete section 9 before this document is authoritative.

This guide is the environment inventory for the handover. It records variable **names** and verification steps, never secret values. For the full variable reference, see [Configuration and secrets](../configuration.md).

> **Do not trust `render.yaml` alone.** At this baseline it disagrees with the README and with `.github/workflows/cd-deployment-status.yml`. The live Render workspace may also have moved to a different owner/workspace. Confirm every value below with the person who controls the provider.

---

## 1. Source-of-truth rule

Use this order when facts conflict:

1. The live provider dashboard/API (Render, database, R2, email, AI, DNS) — authoritative.
2. The current deployed commit's environment configuration.
3. The repository's current `main`/`dev` files.
4. Historical documentation and `render.yaml` — hints only.

A repository file cannot prove that a secret exists, that a service is live, or that a database is the one being used. A successful `/health` response does not prove database, R2, email, MFA, or AI readiness.

---

## 2. Environment matrix

| Environment | Branch | Frontend URL | API URL | Database | R2 bucket | Email | AI worker | Status |
|---|---|---|---|---|---|---|---|---|
| Local | working tree | `http://localhost:3030` | `http://127.0.0.1:8010` | Compose PostgreSQL 17 on `127.0.0.1:5432` | Optional local/dev bucket | Mailpit `127.0.0.1:1025` + UI `:8025`, or console | Not started by default | Documented |
| Development | `dev` | **TBC** | **TBC** | **TBC** | **TBC** | **TBC** | **TBC** (usually disabled/suspended) | Deployment owner to confirm |
| Production | `main` | **TBC** | **TBC** | **TBC** | **TBC** (custom domain preferred) | **TBC** (real provider) | **TBC** (only after approval) | Deployment owner to confirm |

### Portable stakeholder deployment

The source checkout supports `compose.production.yaml`; the intended release archive uses the standalone configuration as its default `compose.yaml`. See [Portable deployment](../portable-deployment.md), [external integrations](../docker-integrations.md) and [database recovery](../docker-recovery.md).

| Setting | Portable deployment |
|---|---|
| Server | Client-owned Linux VPS with Docker Engine, Compose and authorized SSH; provider/region/plan TBC |
| Public endpoint | Dedicated HTTPS origin configured through `APP_ORIGIN`; actual domain/DNS TBC |
| Frontend / API | Next.js on private port 3000; FastAPI on private port 8000; same-origin `/api/v1` proxy |
| Database | PostgreSQL 17 on private port 5432; persistent Docker volume |
| Reverse proxy | Caddy; ports 80/443 in production, persistent certificate/config volumes |
| R2 | Client-owned bucket, scoped Object Read & Write credentials and public HTTPS delivery base; account/bucket TBC |
| Email | Client-owned Resend or SMTP account; verified sending domain TBC |
| AI | Optional Compose `ai` profile, disabled by default; client-owned project, approval and activation timestamp TBC |
| Secrets | Private environment file and approved vault; no values in Git or the archive |
| Evidence | Local HTTPS, private application ports, migration, bootstrap, persistence, restore and independent QA R2 imports passed; production infrastructure not yet validated |

The existing Render rows above describe a separate environment inventory, not the portable installation. Do not copy the original team's provider credentials into the client environment. Record actual values and ownership after the client provisions its server/accounts.

### Known historical references (unverified)

These values appear in the repository. They may be stale, may refer to a previous Render workspace, or may conflict. Do not use them for changes until confirmed.

| Source | Claim |
|---|---|
| `README.md` | Live dev frontend: `https://jhep-frontend-dev.onrender.com` |
| `render.yaml` | Services `jhep-backend`, `jhep-frontend`, database `jhep-db`; API target `https://jhep-backend.onrender.com`; CORS `https://jhep-frontend.onrender.com`; free plans; health check `/health` |
| `docs/configuration.md` | Repeats the `render.yaml` service names and backend/frontend target values |
| `cd-deployment-status.yml` | Dev frontend `srv-dbuci44ipgvc738h1nt0` → `https://jhep-frontend-dev.onrender.com`; dev backend `srv-dbubt18jo6nc739keo40` → `https://jhep-backend-dev.onrender.com`; prod frontend `srv-dbv0j4qjnfac73c7qim0` → `https://jhep-frontend-prod.onrender.com`; prod backend `srv-dbv0875g1s2s73dpggig` → `https://jhep-backend-prod.onrender.com` |
| `render.yaml` | `MEDIA_BASE_URL=https://pub-713ad91f850a485aa4019789c15ebc7b.r2.dev` (public delivery base, not a secret) |

If the deployment has moved, update or remove these references rather than leaving contradictory instructions.

---

## 3. Local environment

### 3.1 Ports and services

| Service | Address | Notes |
|---|---|---|
| Frontend | `http://localhost:3030` | Next.js dev server |
| Backend | `http://127.0.0.1:8010` | FastAPI/Uvicorn |
| API docs | `http://localhost:8010/docs` | Only with `ENVIRONMENT=local` |
| PostgreSQL | `127.0.0.1:5432` | Compose; host port configurable via `POSTGRES_PORT` |
| Mailpit SMTP | `127.0.0.1:1025` | Local email catcher |
| Mailpit UI | `http://127.0.0.1:8025` | Read verification/reset messages here |

### 3.2 Setup

```bash
cp .env.example .env
cp frontend/.env.example frontend/.env.local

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

Minimum local backend settings:

```dotenv
ENVIRONMENT=local
POSTGRES_DB=jhep_db
POSTGRES_USER=jhep
POSTGRES_PASSWORD=<local-only password>
JWT_SECRET_KEY=<long random value>
MFA_ENCRYPTION_KEY=<stable local value>
EMAIL_DELIVERY=mailpit
FRONTEND_BASE_URL=http://127.0.0.1:3030
```

Local frontend setting:

```dotenv
BACKEND_PROXY_TARGET=http://127.0.0.1:8010
# Leave NEXT_PUBLIC_API_URL unset.
```

Seed only disposable local data:

```bash
cd backend
python -m scripts.seed_demo_admin --confirm-local
python -m scripts.seed_demo_exams --confirm-local
```

Never run `--confirm-local` seeders or integration/load tests against a deployed database. The scripts include local-safety checks, but the operator remains responsible for confirming the target.

---

## 4. Environment variable inventory

### 4.1 Backend API

The backend reads `<repo>/.env` locally and process environment in deployment. Required settings fail fast; optional integrations degrade cleanly.

| Variable | Required | Secret? | Purpose / notes |
|---|---|---|---|
| `ENVIRONMENT` | Recommended | No | `local` or `production`; default `production`. `local` enables docs and omits HSTS. Never set `local` on a deployment. |
| `POSTGRES_DB` | Yes | No | Database name. |
| `POSTGRES_USER` | Yes | No | Database user. |
| `POSTGRES_PASSWORD` | Yes | **Yes** | Database password. |
| `POSTGRES_HOST` | Yes (default exists) | No | `127.0.0.1` local; provider host in deployment. |
| `POSTGRES_PORT` | Yes (default exists) | No | Default `5432`. |
| `DB_POOL_SIZE` | No | No | SQLAlchemy pool size per process; default `5`. |
| `DB_MAX_OVERFLOW` | No | No | Pool overflow per process; default `10`. |
| `DB_POOL_TIMEOUT` | No | No | Pool wait timeout; default `30`. |
| `JWT_SECRET_KEY` | Yes | **Yes** | JWT signing key. Worker uses a separate random value. |
| `JWT_ALGORITHM` | No | No | `HS256` only. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | No | Generic token lifetime; default `30`. |
| `LEARNER_ACCESS_TOKEN_HOURS` | No | No | Full learner/full-session lifetime; default `12`. |
| `CORS_ORIGINS` | Recommended | No | Comma-separated browser origins allowed to call the API directly. The frontend normally uses same-origin proxy. |
| `MAX_EXAM_QUESTIONS` | No | No | Exam hard ceiling; default and maximum `100`. |
| `MEDIA_BASE_URL` | For images | No | Public **HTTPS** R2 delivery base, no trailing slash. |
| `R2_ACCOUNT_ID` | For writes | No (private) | Cloudflare account ID for the S3 API endpoint. |
| `R2_ACCESS_KEY_ID` | For writes | **Yes** | Scoped R2 token access key. |
| `R2_SECRET_ACCESS_KEY` | For writes | **Yes** | Scoped R2 token secret. |
| `R2_BUCKET_NAME` | For writes | No | Question-image/import-asset bucket. |
| `MAX_QUESTION_IMAGE_BYTES` | No | No | Max encoded upload; default 5 MiB, hard ceiling 20 MiB. |
| `MAX_QUESTION_IMAGE_PIXELS` | No | No | Max decoded pixels; default 20,000,000. |
| `EMAIL_DELIVERY` | Recommended | No | `console`, `mailpit`, `smtp`, or `resend`. |
| `EMAIL_FROM` | Recommended | No | Sender address. |
| `EMAIL_SMTP_HOST` | For SMTP | No | SMTP host. |
| `EMAIL_SMTP_PORT` | For SMTP | No | SMTP port. |
| `EMAIL_SMTP_USER` | For SMTP | Depends | SMTP username. |
| `EMAIL_SMTP_PASSWORD` | For SMTP | **Yes** | SMTP password. |
| `EMAIL_SMTP_STARTTLS` | No | No | STARTTLS toggle. |
| `EMAIL_API_KEY` | For Resend | **Yes** | Resend API key. |
| `VERIFICATION_LINK_BASE` | Recommended | No | Backend verification endpoint base. |
| `FRONTEND_BASE_URL` | Recommended | No | Browser redirect origin for verification/reset. |
| `VERIFY_TOKEN_TTL_HOURS` | No | No | Verification token lifetime; default `24`. |
| `RESEND_INTERVAL_SECONDS` | No | No | Verification resend throttle; default `60`. |
| `RESET_TOKEN_TTL_HOURS` | No | No | Reset token lifetime; default `1`. |
| `RESET_MIN_INTERVAL_SECONDS` | No | No | Reset request throttle; default `60`. |
| `MFA_ENCRYPTION_KEY` | **Yes for admin MFA** | **Yes** | Stable key that encrypts TOTP secrets. Optional at startup but mandatory for enrollment/promotion. Never replace without a migration/re-enrollment plan. |
| `MFA_CHALLENGE_MINUTES` | No | No | Challenge lifetime; default `5`. |
| `MFA_MAX_ATTEMPTS` | No | No | Failed codes before lock; default `5`. |
| `MFA_RECOVERY_CODE_COUNT` | No | No | Recovery codes issued; default `8`. |
| `AI_SHORT_ANSWER_ENABLED` | For AI | No | Must be exactly `true` to enable; default/disabled is fail-closed. |
| `AI_SHORT_ANSWER_START_AT` | For AI | No | UTC watermark for processing new submissions; set only at approved activation. |
| `PORT` | Provider | No | Uvicorn port; deployment platform commonly injects it. |

### 4.2 Frontend

| Variable | Required | Secret? | Purpose |
|---|---|---|---|
| `BACKEND_PROXY_TARGET` | Yes in deployment | No | Runtime FastAPI base for the same-origin `/api/v1` proxy. Do **not** append `/api/v1`. |
| `NEXT_PUBLIC_API_URL` | No | No | Normally unset/empty. Public and build-time; a localhost value breaks hosted browsers. |
| `NODE_ENV` | Provider | No | `production` in deployed frontend images. |
| `PORT` | Provider | No | Next.js server port; container default 3000. |
| `NEXT_TELEMETRY_DISABLED` | No | No | Set to `1` in the image. |

### 4.3 AI worker

The worker reuses the backend `Settings`, so database variables and **a** `JWT_SECRET_KEY` are required even though it does not authenticate user JWTs. Use a separate strong random JWT value for the worker, not the API's signing key.

| Variable | Required | Secret? | Purpose |
|---|---|---|---|
| `POSTGRES_DB/USER/PASSWORD/HOST/PORT` | Yes | Password **yes** | Same database/environment as the API. |
| `JWT_SECRET_KEY` | Yes | **Yes** | Settings requirement; use a separate random value. |
| `AI_SHORT_ANSWER_ENABLED` | Yes | No | Must match the API's approved activation value. |
| `AI_SHORT_ANSWER_START_AT` | Yes for enabled work | No | UTC watermark; must match the API. |
| `OPENAI_API_KEY` | Yes for enabled work | **Yes** | Worker-only restricted key with independent spending limit. |

Do not set `OPENAI_API_KEY` on the frontend or API service. Do not build it into an image or pass it as a build argument.

### 4.4 GitHub Actions and provider credentials

| Item | Where | Purpose |
|---|---|---|
| `RENDER_API_KEY` | GitHub repository/org secret | Required by `cd-deployment-status.yml` to verify Render deploys. |
| `GITHUB_TOKEN` | Automatic | CI checkout and GHCR push in `cd-publish.yml`. |
| GitHub environments `dev`, `production` | Repository settings | Deployment status/approval and environment-scoped secrets if used. |
| GHCR packages | GitHub org/user packages | Images published from `main`; confirm visibility and retention. |
| Render workspace access | Render team | Service management and deploy history. |
| Database credentials | Provider secret store | API/worker only. |
| R2 token | Provider secret store | Backend only, scoped to the bucket. |
| Email provider credentials | Provider secret store | Backend only. |
| OpenAI project/key | Provider secret store | Worker only; separate spending limit. |

---

## 5. Configuration relationships that must stay consistent

| Pair | Rule |
|---|---|
| `BACKEND_PROXY_TARGET` ↔ backend URL | Must point to the API origin, no `/api/v1` suffix. |
| `FRONTEND_BASE_URL` ↔ frontend URL | Verification/reset redirects must land on the deployed frontend. |
| `CORS_ORIGINS` ↔ frontend origin | Include any direct browser origin; same-origin proxy reduces reliance on CORS. |
| `MEDIA_BASE_URL` ↔ R2 bucket | Must be the public HTTPS base for the same bucket referenced by write credentials. |
| API `AI_SHORT_ANSWER_ENABLED/START_AT` ↔ worker | Must match at activation; both disabled otherwise. |
| `ENVIRONMENT` ↔ deployment | Never `local` on a deployment. |
| Database URL ↔ migration history | API, worker and any admin shell must point to the same database. |
| `MFA_ENCRYPTION_KEY` ↔ database | All API replicas for one database share the same key; never share a database across keys. |

---

## 6. Verification checklist for any environment

Run these only after confirming you are targeting the intended environment. Do not mutate data during verification unless the environment is disposable.

```bash
# 1. API liveness (does not prove DB readiness)
curl -fsS https://<api-host>/health

# 2. Docs must be disabled outside local
curl -s -o /dev/null -w '%{http_code}\n' https://<api-host>/docs   # expect 404

# 3. Frontend responds and carries security headers
curl -fsS -o /dev/null -w '%{http_code}\n' https://<frontend-host>/login
curl -sI https://<frontend-host>/login | grep -i -E 'content-security-policy|strict-transport-security'

# 4. API security headers/HSTS
curl -sI https://<api-host>/health | grep -i -E 'strict-transport-security|x-frame-options|x-content-type-options'

# 5. Same-origin proxy reaches the API (expect a structured API response, not 502/504)
curl -s -o /dev/null -w '%{http_code}\n' https://<frontend-host>/api/v1/categories
```

Then verify in the application with **synthetic** data:

- [ ] Register a new learner; receive and use the verification email; sign in.
- [ ] Administrator can sign in with password + MFA; `/account/security` works; recovery codes are available.
- [ ] Admin dashboard, users/roles, catalog, question bank, imports, practice exams and reports load.
- [ ] Create/submit a question through draft → review → publish, including an image if R2 is configured.
- [ ] Sit an exam: generation, autosave, refresh/recovery, submission, result, review, history, journal.
- [ ] Manual grading queue: grade a written answer, revise it, confirm result recalculation.
- [ ] AI feedback remains disabled unless explicitly approved; if enabled, verify provisional status, fallback, and no final-grade mutation.
- [ ] Audit log records the exercised actions.

Database/schema checks (from a trusted shell with the target environment configured):

```bash
alembic current
alembic heads          # exactly one head expected; current should match the release
```

Current repository has 41 revision files. JHEP-248 reported head `a248001a0e01`; **verify against the deployed database**, do not assume.

---

## 7. Deployment tracking and release mechanics

| Workflow | Trigger | What it does |
|---|---|---|
| `ci-backend.yml` | Push to `main`/`dev` (backend paths), every PR | Ruff lint/format, fast pytest, Compose validation, PostgreSQL integration suite, teardown |
| `ci-frontend.yml` | Push to `main`/`dev` (frontend paths), every PR | Install, lint, Next typegen, `tsc`, Vitest, production build, warning-only `npm audit` |
| `ci-docker.yml` | Push to `main`/`dev` (app paths), every PR | Builds frontend and backend images (no push) |
| `cd-publish.yml` | Push to `main` | Builds and pushes `frontend`/`backend` images to GHCR with `latest` and `sha-<commit>` tags |
| `cd-deployment-status.yml` | Push to `dev`/`main` (app paths) or manual dispatch | Waits for matching live Render deployments, checks `/health` and `/login`, reports GitHub deployment for Jira |

Notes:

- **Render deploys outside GitHub.** The status workflow verifies; it does not deploy. Configuration docs say Render automatically deploys `dev`.
- The status workflow contains hard-coded Render service IDs/URLs. If the workspace moved, update these before relying on deployment reporting.
- The status workflow checks only frontend/backend, not the AI worker or database migrations.
- `cd-publish.yml` publishes GHCR images, but `render.yaml` builds from Dockerfiles. Confirm which path the live services actually use.
- Branch protection should require the CI checks. Verify in repository settings; it is not established by source files.

---

## 8. Provider-specific records to capture

### PostgreSQL

- Provider, plan, region, version, storage, connection limit, high-availability/read replicas.
- Database name/user/role ownership; whether the app user owns schema or uses migrations separately.
- Backup schedule, retention, encryption, point-in-time recovery, restore procedure and last restore test.
- Maintenance window and connection-pool budget vs `DB_POOL_SIZE` × API process count.

### Cloudflare R2

- Account ID, bucket name(s), region/jurisdiction, public delivery base/custom domain.
- Token scope (bucket-only read/write), rotation owner, object lifecycle/retention.
- Whether development and production use separate buckets.
- How object deletion/unreferenced cleanup is performed.

### Email

- Provider and transport (`smtp` or `resend`), sending domain, DNS/SPF/DKIM/DMARC status.
- From address, reply-to, bounce/complaint handling, quota.
- Whether production uses the same provider as development.
- Verification/reset link destinations and token TTLs.

### AI

- Provider project/key ownership, model, spending limit, usage alerts.
- Approval status, opt-in/retention policy, activation watermark for each environment.
- Worker service name/ID/region/plan and whether it is suspended or running.
- Who may enable/disable and how incidents are handled.

### DNS/TLS

- Registrar, DNS zone owner, frontend/API hostnames, certificate renewal, HSTS implications.
- Any CDN/proxy in front of Render/R2.

---

## 9. Deployment-owner fill-in form

The deployment owner should replace every **TBC** and record evidence (dashboard link, screenshot reference, or command output). Do not record secrets.

### Development

| Field | Value |
|---|---|
| Provider/workspace | TBC |
| Frontend service name | TBC |
| Frontend service ID | TBC |
| Frontend URL | TBC |
| Backend service name | TBC |
| Backend service ID | TBC |
| Backend URL | TBC |
| Region | TBC |
| Plan(s) | TBC |
| Branch/auto-deploy | TBC |
| Root directory / Dockerfile | TBC |
| Health check path | TBC |
| PostgreSQL service/plan/region | TBC |
| R2 bucket | TBC |
| Email transport/provider | TBC |
| AI worker service/status | TBC |
| Deployed commit SHA | TBC |
| Last verified (date/person) | TBC |

### Production

| Field | Value |
|---|---|
| Provider/workspace | TBC |
| Frontend service name | TBC |
| Frontend service ID | TBC |
| Frontend URL / custom domain | TBC |
| Backend service name | TBC |
| Backend service ID | TBC |
| Backend URL / custom domain | TBC |
| Region | TBC |
| Plan(s) | TBC |
| Branch/auto-deploy | TBC |
| Root directory / Dockerfile | TBC |
| Health check path | TBC |
| PostgreSQL service/plan/region | TBC |
| Backups / restore owner | TBC |
| R2 bucket / custom domain | TBC |
| Email transport/provider | TBC |
| AI worker service/status | TBC |
| Deployed commit SHA | TBC |
| Last verified (date/person) | TBC |

### Access and ownership

| Item | Owner | Recovery/escrow | Last verified |
|---|---|---|---|
| GitHub org/repo | TBC | TBC | TBC |
| Render workspace | TBC | TBC | TBC |
| Database provider | TBC | TBC | TBC |
| Cloudflare/R2 | TBC | TBC | TBC |
| Email provider/DNS | TBC | TBC | TBC |
| OpenAI project | TBC | TBC | TBC |
| Jira/project board | TBC | TBC | TBC |
| Monitoring/logging | TBC | TBC | TBC |
| Secret vault | TBC | TBC | TBC |

---

## 10. Secret handling and drift

- Keep secrets in the provider's secret store or an approved password manager, scoped by environment.
- Do not share secrets between development and production.
- After rotating a secret, update every consumer and restart/redeploy the affected service.
- `MFA_ENCRYPTION_KEY` cannot be casually rotated: existing TOTP secrets are encrypted with it. Replacing it without a migration/re-enrollment plan locks administrators out.
- Rotating `JWT_SECRET_KEY` invalidates existing sessions (users must sign in again).
- Rotating database credentials requires coordinated API/worker updates; expect connection interruption.
- Rotating the R2 token requires updating the backend only; image URLs remain public via `MEDIA_BASE_URL`.
- Rotating `RENDER_API_KEY` requires updating the GitHub secret for deployment-status reporting.
- Record the rotation date and owner. Never record the value.

When in doubt, stop and ask the deployment owner. A wrong environment target is worse than a delayed handover.
