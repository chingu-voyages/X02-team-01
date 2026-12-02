# JHEP-224 — Browser and worker integration QA

This opt-in suite uses a new local PostgreSQL database named
`jhep194_qa_<digits>`, real browser authentication and submission, the actual
worker with an injected HTTP mock, the real feedback endpoints, and final human
grading. It never reads the real API credential or starts a live worker.
The normal Playwright configuration does not discover `e2e-ai/`.

## Local Linux setup

Stop any existing local API and Next.js servers on 8010 and 3030. From the
repository root, in one terminal with the backend venv available:

```bash
docker compose up -d --wait postgres
export POSTGRES_HOST=127.0.0.1
export POSTGRES_DB="jhep194_qa_$(date +%s)"
docker compose exec -T postgres createdb -U "$(docker compose exec -T postgres printenv POSTGRES_USER)" "$POSTGRES_DB"
cd backend
source .venv/bin/activate
python -m alembic upgrade head
cd ../frontend
npx playwright install chromium firefox webkit
npx playwright test -c playwright.ai.config.ts --project=chromium-desktop
npx playwright test -c playwright.ai.config.ts
```

Do not continue after failed creation or migration. The existing root `.env`
provides remaining local DB settings; the exported DB name and host override
it. If the local port is not 5432, ensure the inherited configuration matches.
Keep the same terminal for these commands. Do not point this at Render or a
shared DB. No database is automatically deleted; the fresh database can be
removed manually after review if desired. The QA config refuses pre-existing
web servers. Do not start another worker concurrently. Failure traces contain
synthetic credentials/session data; keep them local.

The four scenarios run across seven browser/viewport projects (28 cases).
Immediate and deferred paths use real persisted AI output; the fallback cases
use a screened answer or a simulated provider HTTP 429. The original learner
answer and final human grade remain separate. The tests also check ownership,
reviewer role, non-short-answer exclusion, no duplicate dispatch, no automatic
final grade, and horizontal overflow. A live synthetic smoke test is still
required separately before hosted activation; these tests do not prove live
provider quality, universal injection resistance, or hosted connectivity.
