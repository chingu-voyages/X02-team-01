# Developer onboarding

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Audience:** a developer who needs to run, understand, change, and verify JHEP
**Goal:** get from a clean checkout to a working local system and a safe first change without needing the original team.

For the change map and invariants, see [developer-handoff](../developer-handoff.md). For request flows and integration points, see [wiring and integrations](./wiring-and-integrations.md). For task recipes, see the [change cookbook](./change-cookbook.md).

---

## 1. Prerequisites

- Git
- Python 3.12
- Node.js 22 and npm
- Docker with Compose
- Free local ports `3030`, `5432`, `8010`, `8025`, and `1025`

The backend virtual environment in `backend/.venv` is optional; create it from the supported Python version.

---

## 2. Configure the local environment

From the repository root:

```bash
test -f .env || cp .env.example .env
test -f frontend/.env.local || cp frontend/.env.example frontend/.env.local
```

Edit `.env` and set at least:

```dotenv
ENVIRONMENT=local
POSTGRES_PASSWORD=choose-a-local-password
JWT_SECRET_KEY=generate-a-local-secret
MFA_ENCRYPTION_KEY=generate-a-local-key
EMAIL_DELIVERY=mailpit
CORS_ORIGINS=http://localhost:3030
FRONTEND_BASE_URL=http://127.0.0.1:3030
```

Generate secrets with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Use a different value for `JWT_SECRET_KEY` and `MFA_ENCRYPTION_KEY`. Once local administrators have enrolled MFA, **do not replace `MFA_ENCRYPTION_KEY`** or their TOTP secrets become unreadable.

In `frontend/.env.local`, keep the runtime proxy pointed at the local API:

```dotenv
BACKEND_PROXY_TARGET=http://127.0.0.1:8010
```

Do **not** set `NEXT_PUBLIC_API_URL` for normal local work. The browser calls same-origin `/api/v1/*`, and the Next.js server proxies to FastAPI at request time.

> Never commit `.env`, `frontend/.env.local`, provider keys, or real credentials. The examples contain names and placeholders only.

---

## 3. Start dependencies and apply migrations

From the repository root:

```bash
docker compose up -d --wait postgres mailpit
```

Then, from `backend/`:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
alembic upgrade head
```

Confirm there is one migration head before changing schema:

```bash
alembic heads
```

If more than one head is reported, do not guess. Read the migration graph and resolve it deliberately.

---

## 4. Seed disposable local data

All seed scripts are local-only and require `--confirm-local`. Never run them against a deployed database.

From `backend/` with the virtual environment active:

```bash
python -m scripts.seed_demo_admin --confirm-local
python -m scripts.seed_demo_exams --confirm-local
```

Optional learner-journey data:

```bash
python -m scripts.seed_demo_journey --confirm-local
```

Local demo credentials are intentionally simple and must never be reused:

| Role | Email | Password |
|---|---|---|
| Administrator | `jhep159-demo-admin@example.test` | `DemoAdm1n!` |
| Learner | `jhep29-demo-learner@example.test` | `DemoL3arner!` |

The administrator must complete MFA enrollment on first administrative use. Use any TOTP authenticator with the locally generated secret.

---

## 5. Run the application

Backend, from `backend/`:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8010
```

Frontend, in a second terminal from `frontend/`:

```bash
npm ci
npm run dev -- --port 3030
```

Local URLs:

| Service | URL |
|---|---|
| Frontend | `http://localhost:3030` |
| API | `http://127.0.0.1:8010` |
| API docs (local only) | `http://127.0.0.1:8010/docs` |
| Mailpit | `http://127.0.0.1:8025` |

The API docs are disabled whenever `ENVIRONMENT` is not `local`.

---

## 6. First verification

Complete this before changing code:

- [ ] `GET http://127.0.0.1:8010/health` returns `{"status":"ok"}`.
- [ ] The frontend loads at `http://localhost:3030`.
- [ ] The demo learner can sign in, see the catalog, start an exam, answer a question, submit, and view results.
- [ ] The demo administrator can sign in, enroll MFA, and open the admin screens.
- [ ] A registration email appears in Mailpit when using `EMAIL_DELIVERY=mailpit`.
- [ ] `http://127.0.0.1:8010/docs` loads because `ENVIRONMENT=local`.
- [ ] Focused backend and frontend tests pass.

If any step fails, use the troubleshooting table below before assuming the code is broken.

---

## 7. Daily workflow

1. Start from the current `dev` branch and create a focused branch.
2. Find the owning domain in the [feature inventory](./feature-inventory.md) and [change map](../developer-handoff.md#1-where-to-make-changes).
3. Read the existing code, tests, and feature document before adding a new abstraction.
4. Preserve transaction ownership, authorization checks, error shapes, historical data, and the invariants in [developer-handoff](../developer-handoff.md#3-critical-invariants).
5. Add tests at the same layer as the change, plus a browser journey when the change crosses a user workflow.
6. Update the API contract, configuration docs, and relevant feature document in the same change.
7. Run the quality gates below.
8. Open a PR against `dev` and wait for the required CI jobs.

Do not commit secrets, generated local data, Playwright traces, or `.env` files.

---

## 8. Quality gates

Backend, from `backend/` with the virtual environment active:

```bash
python -m pip check
ruff check .
ruff format --check .
pytest -q -rs
```

The PostgreSQL integration suite needs an explicitly isolated database. Set its `POSTGRES_*` variables, confirm the target is disposable, then run:

```bash
RUN_DB_INTEGRATION=1 pytest -q -rs
```

Frontend, from `frontend/`:

```bash
npm run lint
npx next typegen
npx tsc --noEmit
npx vitest run
npm run build
npm audit --omit=dev --audit-level=high
```

Browser tests, from `frontend/`:

```bash
npx playwright install chromium firefox webkit
npx playwright test --workers=1
```

Never point seed scripts, integration tests, or browser suites at a deployed environment. The default Playwright setup seeds disposable local data and expects the local API on port `8010` and frontend on port `3030`.

Optional load/stress scenarios live in the [performance runner guide](../../performance/README.md). They require the isolated `jhep249-*` Docker resources and synthetic data; never target a deployed environment.

---

## 9. Troubleshooting

| Symptom | Check |
|---|---|
| Backend will not start | `.env` has `POSTGRES_*`, `JWT_SECRET_KEY`, and a valid `ENVIRONMENT`; dependencies are installed in the active Python 3.12 environment. |
| Database connection refused | `docker compose ps`; confirm PostgreSQL is healthy and `POSTGRES_HOST`/`POSTGRES_PORT` match the container mapping. |
| `alembic upgrade head` reports multiple heads | Run `alembic heads`; resolve the graph in a dedicated migration PR instead of editing an applied revision. |
| Frontend shows "backend unavailable" | FastAPI is running on `8010`; `frontend/.env.local` has `BACKEND_PROXY_TARGET=http://127.0.0.1:8010`; do not set `NEXT_PUBLIC_API_URL`. |
| API docs return 404 | Set `ENVIRONMENT=local` and restart the backend. |
| Verification email missing | Check Mailpit at `8025`; confirm `EMAIL_DELIVERY=mailpit` and inspect the backend startup log for the email transport diagnostic. |
| Administrator cannot reach admin screens | Complete MFA enrollment first. A lost or replaced `MFA_ENCRYPTION_KEY` makes existing TOTP secrets unreadable. |
| Image missing | Confirm `MEDIA_BASE_URL` and backend R2 settings. Do not delete R2 objects without verifying question references. |
| Exam save conflict | Reload the server-confirmed revision. Do not overwrite newer answers or fabricate a success response. |
| Tests modify local data unexpectedly | Stop and use a disposable database. Integration, seed, and E2E suites are not safe against shared data. |

---

## 10. Next steps

- Read the [wiring and integrations](./wiring-and-integrations.md) guide before adding a new integration.
- Use the [change cookbook](./change-cookbook.md) for the common change paths.
- Keep the [feature inventory](./feature-inventory.md) and [API reference](./api-reference.md) current when behavior changes.
