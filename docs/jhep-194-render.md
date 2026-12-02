# JHEP-194 — Render deployment runbook

The web API and the worker reuse the backend Docker image. The API keeps its
existing default command and owns Alembic migrations. The worker uses the
Docker command override `python -m scripts.run_short_answer_ai_worker --run`.
Do not run migrations concurrently from the worker. Build and verify the image
before merging:

```bash
docker build -t jhep-ai-backend:local backend
docker run --rm jhep-ai-backend:local python -m scripts.run_short_answer_ai_worker --help
docker run --rm -e AI_SHORT_ANSWER_ENABLED=false jhep-ai-backend:local python -m scripts.run_short_answer_ai_worker --run --once
```

These commands need no database or API credential. The last command should
print the disabled message and exit successfully. It is a smoke test, not a
long-running disabled service: the current worker exits when disabled.

## Deployment order

1. Finish full QA, agree to the screened acceptance policy, and verify that the
   target database is isolated for synthetic development testing. Real learner
   data processing, retention, opt-in policy and spending require client approval.
2. Merge and deploy to `dev`. Keep AI disabled. Verify the backend migration
   succeeded, the health endpoint responds, and existing exams still work.
3. Create one Docker background worker in the same environment and region as
   the development database, using the merged branch and the same repository.
   Set Docker build context `backend`, Dockerfile `backend/Dockerfile` (or the
   equivalent paths relative to the configured root), and the command above.
   Choose the smallest suitable paid compute plan only with budget approval.
   Keep automatic deploy disabled during initial rollout and coordinate future
   worker updates with backend migrations. Do not start a disabled worker as a
   permanent service: leave it uncreated/suspended until activation.
4. Use the internal PostgreSQL connection details for that environment. Set
   POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD.
   The shared Settings class also requires JWT_SECRET_KEY; for this worker use
   a separate strong random value, not the API signing key. The worker does not
   authenticate user JWTs. Do not copy unrelated service secrets.
5. Configure the web API and worker with matching AI_SHORT_ANSWER_ENABLED and
   AI_SHORT_ANSWER_START_AT values at approved activation. Start with both
   disabled. Set a stable explicit UTC watermark immediately before the first
   authorized synthetic submission. Do not use an old timestamp to backfill.
   Set OPENAI_API_KEY only on the worker using Render secret configuration, not
   the frontend, web API, source files, build arguments or logs. Use a restricted
   environment-specific key and independent enforced provider spending limits.
6. After the database migration is live and configuration is confirmed, start
   the worker. With new synthetic short answers check immediate and deferred
   feedback, manual review fallback, unchanged grades, and no duplicate calls.
   Verify actual usage and logs without printing response text or secrets.
7. For production repeat the process on `main` against the production database
   only after stakeholder approval and development smoke tests. Use a separate
   client-owned provider project/key and a new approved activation watermark.

## Disable and rollback

Suspend the worker to stop new dispatches; in-flight requests may finish.
Set AI_SHORT_ANSWER_ENABLED=false on the API and worker. Environment changes
require a restart/redeploy; keep the worker suspended when disabled. Previously
stored permitted feedback remains readable. Manual grading is unaffected.
Do not downgrade the AI migrations or delete the spending ledger to roll back.
Rotate/revoke keys if exposed; never share them in tickets or chat.

## Scope

No new database, cache, public AI route, or frontend API credentials are needed.
This runbook does not provision a paid service automatically. The repository's
existing render.yaml describes generic services and is not assumed to match
live development/production resources. Confirm actual workspace, service plans,
database and region before making changes. The existing deployment-status CI
workflow tracks only frontend/backend, not worker deployments; verify worker
version and health separately during release.
