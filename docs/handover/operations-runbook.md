# Operations runbook

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Audience:** whoever operates the deployed environments
**Prerequisite:** complete [environments](./environments.md) first. Several commands below need real hostnames, service IDs and provider access that are still **TBC**.

This runbook covers routine deployment, verification, rollback, backup/restore, secret rotation, maintenance and incident response. It deliberately favours safe, reversible steps over speed.

> **Safety rule:** if you are not certain which environment, database or service you are touching, stop. A wrong target can destroy learner data or lock out administrators.

---

## Portable Docker operations (JHEP-250)

For a self-hosted installation, follow [Portable deployment](../portable-deployment.md), [external integrations](../docker-integrations.md) and [administrator bootstrap and recovery](../docker-recovery.md). The provider-specific Render steps below apply only to the existing managed-hosting path.

A local disposable Docker drill verified creation of the first administrator, mandatory MFA enrollment, persistence after container recreation, `pg_dump` backup and restoration into a new database, including the migration revision and synthetic administrator record. A restore targeting the active configured database was refused. This is not proof of production backup retention, recoverability of all records or RTO/RPO. The release owner must approve the final recovery targets and complete a production-like restore drill before launch. Preserve the matching release, original MFA encryption secret and R2 objects separately from database backups.

## 1. Non-negotiable rules

1. **Verify the environment before any mutation.** Confirm provider/workspace, service, database, branch and commit. Repository files alone are not proof.
2. **The API owns migrations.** The API container runs `alembic upgrade head`; the worker must not. Avoid concurrent migration runs while scaling API instances.
3. **Back up before destructive change.** Take a database backup before migrations, major data changes, or restore work. Confirm the backup is readable.
4. **Do not use `alembic downgrade` as a casual rollback.** Many migrations are not safely reversible; prefer rolling forward or restoring a verified backup.
5. **Never log or share secrets or learner content.** No passwords, tokens, SQL parameters, storage keys, MFA secrets, raw answers or provider payloads in logs/tickets/chat/screenshots.
6. **Keep AI disabled/suspended until explicitly approved.** Manual grading remains available regardless of AI state.
7. **Preserve history.** Never rewrite pinned attempts, published versions, final grades, audit records or the AI spending ledger to make a rollback look clean.
8. **Record what you did.** Capture date/time, operator, environment, commit SHA, commands, result, and follow-up.

---

## 2. Roles and access

| Role | Expected access | Responsibilities |
|---|---|---|
| Deployment owner | Provider admin/owner | Workspace, services, database, domains, billing, ownership transfer |
| Application operator | Deploy/log access; no broad secret exposure unless required | Deploy, verify, rollback, incident triage |
| Database operator | Scoped DB/backup access | Backups, restore drills, migration review |
| Security/admin owner | Secret store, MFA recovery authority | Secret rotation, administrator recovery, access review |
| Release approver | GitHub/release permissions | Approve `dev` → `main`, verify release gates |

Use individual accounts and MFA on providers. Avoid shared passwords. Maintain at least two independently secured application administrators.

---

## 3. Standard deployment

### 3.1 Pre-deploy checklist

- [ ] Target environment and branch confirmed.
- [ ] Release commit SHA recorded.
- [ ] CI green on the release PR: backend lint/format/tests, PostgreSQL integration, frontend lint/typecheck/tests/build, Docker builds.
- [ ] Migration diff reviewed; one Alembic head; no unexpected destructive operation.
- [ ] Database backup completed and readable; restore path known.
- [ ] Environment variables/secrets present and drift-free (especially `MFA_ENCRYPTION_KEY`, `JWT_SECRET_KEY`, email, R2, proxy target, CORS, `FRONTEND_BASE_URL`, AI flags).
- [ ] AI worker state confirmed (suspended/disabled unless activation is approved).
- [ ] Stakeholders notified for production.
- [ ] Rollback plan and owner named.

### 3.2 Development deployment

1. Merge the approved feature PR into `dev` through the protected branch flow.
2. Render (or the actual provider) builds/deploys the changed service(s). Confirm auto-deploy is enabled for `dev`; Render deploys outside GitHub.
3. Watch the provider build/deploy log. The API runs `alembic upgrade head` before Uvicorn.
4. Watch the `CD - Verified Render deployments for Jira` workflow. If the workspace/service IDs moved, it will fail verification even if deployment succeeded; fix the workflow or verify manually.
5. Run the [post-deploy verification](#4-post-deploy-verification).

### 3.3 Production release

1. Confirm the development environment has passed verification with synthetic data.
2. Open a release PR from `dev` to `main` through branch protection; obtain approval.
3. Merge to `main`. `cd-publish.yml` builds/pushes GHCR images; Render deploys production (confirm whether it builds from source or consumes GHCR).
4. Confirm the production database backup is current **before** the API applies migrations.
5. Deploy one service at a time if the provider allows; coordinate API before/after worker as appropriate.
6. Verify production with synthetic/approved test accounts. Do not use real learner data for smoke tests.
7. Record the live SHA and deployment result.
8. Keep the previous successful deploy available for rollback.

### 3.4 Migration coordination

- The API Docker command is:
  ```sh
  alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
  ```
- The worker command is:
  ```sh
  python -m scripts.run_short_answer_ai_worker --run
  ```
  It overrides the API command and therefore does **not** run migrations.
- If the provider runs multiple API instances, ensure only one migration runs or use a controlled pre-deploy migration job. The current design assumes a single migrating API process.
- Never manually `alembic stamp` unless you have verified the schema state and documented why.

---

## 4. Post-deploy verification

### 4.1 Automated checks

```bash
curl -fsS https://<api-host>/health
curl -s -o /dev/null -w '%{http_code}\n' https://<api-host>/docs          # expect 404
curl -fsS -o /dev/null -w '%{http_code}\n' https://<frontend-host>/login  # expect 200
curl -s -o /dev/null -w '%{http_code}\n' https://<frontend-host>/api/v1/categories
```

Check provider logs for:
- migration success/failure;
- email transport startup diagnostic;
- repeated 5xx, 502/504 proxy errors, database connection/pool errors;
- worker startup or disabled/suspended state.

### 4.2 Manual application checks (synthetic data)

- [ ] Register → verify email → sign in.
- [ ] Administrator password + MFA sign-in; `/account/security`.
- [ ] Create a question, submit for review, approve/publish.
- [ ] Optional image upload and public URL render (if R2 configured).
- [ ] Create a practice exam; sit an attempt; autosave; refresh/recover; submit.
- [ ] MCQ result and review.
- [ ] Manual grade a written answer; revise; result recalculates.
- [ ] Dashboard/reports load; audit log records exercised actions.
- [ ] AI disabled/suspended unless approved; if enabled, provisional feedback only.

Record pass/fail/skip and any blocked provider feature. Do not declare success from `/health` alone.

---

## 5. Rollback

### 5.1 Decide the rollback type

| Situation | Preferred action |
|---|---|
| Bad frontend/backend code, compatible schema | Redeploy previous successful commit/image |
| Bad migration, schema incompatible with old code | Roll forward with a fix, or restore verified backup after approval |
| Bad configuration/secret | Revert the variable, redeploy/restart, verify |
| Bad AI worker behavior | Suspend worker; set AI flags false; keep stored feedback readable |
| Data corruption | Stop writes, preserve evidence, restore to a separate database first |

### 5.2 Application rollback

1. Identify the last known-good deployment/SHA in the provider.
2. Confirm the database schema is compatible with that code. If not, do not roll back blindly.
3. Redeploy the previous successful deploy/image, or revert the offending commit through a normal PR.
4. Verify `/health`, frontend login, API proxy, authentication, exam sitting and grading.
5. Record the rollback reason and result.

### 5.3 Database rollback

- Prefer a forward fix.
- If a downgrade is unavoidable:
  1. Take a backup and verify it.
  2. Review the migration's `downgrade()` for destructive operations.
  3. Run `alembic downgrade <revision>` in a controlled shell against the confirmed database.
  4. Verify `alembic current` and `alembic heads`.
  5. Redeploy compatible code and re-verify.
- Do **not** downgrade AI migrations or delete `short_answer_ai_dispatches` to roll back AI. Suspend the worker and disable the flags instead.
- Do not drop tables/objects to "clean up" unless the data owner approves and a backup exists.

### 5.4 Frontend rollback

Redeploy the previous frontend image/commit. Because `BACKEND_PROXY_TARGET` is runtime, you can change the API target without rebuilding only when the proxy behavior permits it. Verify the browser cache/asset version and security headers.

---

## 6. Database backup and restore

**Provider backup/retention is TBC.** Record the actual schedule and test a restore before relying on it. Free/small plans may not include point-in-time recovery.

### 6.1 Logical backup (example)

Use a trusted shell with the target connection details; do not paste the password into shell history. Prefer `PGPASSWORD` via a protected prompt/env file, or a `.pgpass` file with tight permissions.

```bash
pg_dump \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="jhep-$(date -u +%Y%m%dT%H%M%SZ).dump" \
  "postgresql://<user>@<host>:<port>/<database>"
```

Verify the dump is non-empty and readable:

```bash
pg_restore --list jhep-<timestamp>.dump >/dev/null && echo "dump readable"
```

Store the backup encrypted, access-controlled, outside the source repository, and according to the client's retention policy.

### 6.2 Restore drill (recommended)

Restore into a **new, isolated database first**:

```bash
createdb -h <host> -p <port> -U <user> jhep_restore_drill
pg_restore \
  --dbname="postgresql://<user>@<host>:<port>/jhep_restore_drill" \
  --no-owner --no-privileges --clean --if-exists \
  jhep-<timestamp>.dump
```

Then point a disposable application instance at it and verify schema head, login, an attempt, and a grading record. Never overwrite production during a drill.

### 6.3 Restore over production

Only with explicit approval and a maintenance window:

1. Stop writes (maintenance page or scale API down).
2. Preserve the current database/backup as evidence.
3. Restore the verified backup.
4. Run `alembic current`; apply forward migrations if the release requires them.
5. Start the API; verify; restart/suspend the worker as appropriate.
6. Announce completion and record RTO/RPO actuals.

**RPO/RTO are TBC** and depend on the provider plan. Add them to [environments](./environments.md) once confirmed.

---

## 7. Secret rotation

Rotate any secret that may have been exposed, and on a schedule defined by the client. Always update every consumer and redeploy/restart.

| Secret | Impact | Procedure notes |
|---|---|---|
| `JWT_SECRET_KEY` | All sessions invalid | Generate a new random value; update API (and worker's separate value if rotating it); restart; expect re-login. |
| `MFA_ENCRYPTION_KEY` | **High risk** | Existing TOTP secrets are encrypted with it. Do not rotate casually. Plan decryption/re-enrollment/migration; keep a protected backup. Wrong key locks administrators out. |
| Database password | API/worker connectivity | Create/rotate at provider; update API + worker; restart; verify connections; remove old credential. |
| R2 access key/secret | Image upload/import writes fail until updated | Rotate scoped token; update backend; verify upload and public read; old token revoke. |
| Email SMTP/API key | Verification/reset delivery fails | Update provider credential; restart API; send test email; check startup diagnostic. |
| OpenAI API key | AI worker fails; manual grading unaffected | Update worker only; verify spending limit; never expose to API/frontend. |
| `RENDER_API_KEY` | Deployment-status workflow fails | Create new Render API key; update GitHub secret; run a manual status check. |
| Provider account passwords | Broad | Use provider ownership transfer/rotation; enable MFA; record owner. |

After rotation: verify the affected path, confirm old credentials are revoked, and record date/owner (not the value).

---

## 8. Routine maintenance

| Cadence | Task |
|---|---|
| Every deploy | Backup check, migration review, post-deploy verification, record SHA |
| Weekly | Review provider errors/5xx, failed logins/throttling, email delivery, disk/DB growth, AI worker state, certificate expiry |
| Monthly | Dependency/security review (`npm audit`, Python advisories), access review, backup restore spot check, review open risks |
| Quarterly | Full restore drill, secret rotation review, load/capacity review, disaster-recovery tabletop, documentation refresh |
| Per release | Verify branch protection/required checks, GHCR retention, deployment-status workflow, `render.yaml` accuracy |

Recommended monitoring/alerting (not yet implemented in the repository):

- API error rate/latency, 5xx and 502/504 proxy errors.
- Database connections, slow queries, storage, replication/backup status.
- Failed authentication/throttle spikes.
- Email delivery failures/bounces.
- R2 errors and object growth.
- Worker heartbeat/backlog/spend; AI disabled state.
- Certificate/domain expiry.
- Deploy failure notifications.

---

## 9. Incident response

### 9.1 First 15 minutes

1. **Declare** the incident and severity; name an incident lead.
2. **Protect data:** stop writes or suspend the worker if corruption/abuse is possible.
3. **Preserve evidence:** capture logs, deploy SHA, timestamps, dashboards; do not delete data or rotate secrets before preserving what is needed.
4. **Stabilise:** roll back code, revert configuration, fail over, or restore only with the approved plan.
5. **Communicate** status and next update time to stakeholders; avoid speculative root cause.
6. **Record** actions in a timeline.

### 9.2 Severity guide

| Severity | Example | Response |
|---|---|---|
| SEV-1 | Production unavailable; data loss/corruption; admin lockout; suspected breach | Immediate all-hands, stakeholder escalation, preserve evidence, consider maintenance mode |
| SEV-2 | Major feature broken (exam submission, grading, login subset); email down | Urgent fix/rollback during business hours or on-call |
| SEV-3 | Degraded performance, single admin screen, non-critical integration | Normal priority with workaround |
| SEV-4 | Cosmetic/docs issue | Backlog |

### 9.3 Common incidents

| Symptom | First checks | Likely action |
|---|---|---|
| API unavailable / 502 | Provider deploy log, migration failure, DB connectivity, pool exhaustion, crash loop | Fix config/DB; roll back bad deploy; restore if data issue |
| Frontend loads but API calls 502/504 | `BACKEND_PROXY_TARGET`, API `/health`, cold start, safe proxy logs | Correct target; wait/restart; scale/upgrade if cold starts |
| Login fails for everyone | Throttle, clock skew, `JWT_SECRET_KEY` change, DB outage, `sessions_invalid_before` | Verify config/time; clear throttle only through approved means; restore key |
| Administrator cannot use MFA | Missing/wrong `MFA_ENCRYPTION_KEY`, lost authenticator/codes | Restore correct key; use recovery code; operator-assisted recovery; never disable MFA as a fix |
| Verification/reset email missing | Startup diagnostic, provider credentials/DNS, spam/bounce, console transport | Fix provider/domain; resend within throttle; verify tokens |
| Images broken / upload 503 | `MEDIA_BASE_URL`, R2 credentials/bucket, object exists, network | Restore scope/config; do not delete objects without checking references |
| Exam save conflict | Stale `recovery_revision`; concurrent tab/session | Reload authoritative revision; preserve local recovery copy if eligible; expected behavior |
| Submission/grading stuck | Lock/transaction, DB connection, worker/claim state, permission change | Inspect logs/DB state; retry only after confirming no committed write |
| Audit outcome uncertain | Whether the business transaction committed | Verify authoritative record + audit log before retry; never assume/fabricate |
| Migration failed | Wrong DB, missing dependency, lock, duplicate head, destructive step | Stop; inspect `alembic current/heads`; restore or forward-fix; do not stamp blindly |
| High DB connections | Pool size × processes, long transactions, leaked sessions | Reduce pool/processes, fix slow queries, restart carefully |
| 429 for legitimate users | Throttle window/cooldown, shared IP | Confirm policy; avoid disabling globally; use approved support path |
| AI feedback unavailable | Flags/watermark, worker suspended, key/spend limit, stale claim, provider outage | Suspend/disable; manual grading continues; retry after provider recovery |
| Frontend stale assets after deploy | Wrong SHA, CDN/browser cache, build failure | Verify deployed SHA; redeploy; hard-refresh |

### 9.4 Security incident

If a secret or account is suspected compromised:

1. Preserve evidence and declare SEV-1 if data/administrator access is involved.
2. Revoke/rotate the affected credential; update every consumer.
3. Invalidate sessions (`JWT_SECRET_KEY` rotation) if token compromise is possible.
4. For MFA compromise: follow the operator recovery process; do not disable MFA.
5. Review audit logs and provider access logs; determine data exposure.
6. Notify the client/legal owner per their policy; document findings and remediation.

Do not rotate `MFA_ENCRYPTION_KEY` as an incident reflex unless you have a verified re-enrollment plan.

---

## 10. AI worker operations

- **Disabled/uncreated by default.** A disabled worker exits; do not keep it as a permanent service.
- Activation requires matching API/worker `AI_SHORT_ANSWER_ENABLED=true` and a stable UTC `AI_SHORT_ANSWER_START_AT` set immediately before the first authorized submission. Do not backfill with an old timestamp.
- Use a separate worker `JWT_SECRET_KEY`, the same database, and a worker-only `OPENAI_API_KEY` with an independent spending limit.
- Worker command: `python -m scripts.run_short_answer_ai_worker --run` (optionally `--once` for smoke tests).
- Verify no duplicate calls, provisional labels, manual-review fallback, unchanged final grades, and spend/usage.
- Suspend the worker to stop new dispatches; in-flight calls may finish. Set flags false on API and worker, then restart/redeploy.
- Interrupted claims are not automatically retried by the current worker. Investigate stale claims; manual grading remains authoritative.
- Never delete the spend ledger or downgrade AI migrations as rollback.

Full procedure: [AI Render runbook](../jhep-194-render.md).

---

## 11. Disaster recovery

Record these once confirmed with the deployment owner:

| Item | Value |
|---|---|
| Recovery time objective (RTO) | **TBC** |
| Recovery point objective (RPO) | **TBC** |
| Backup location/retention | **TBC** |
| Restore owner | **TBC** |
| Failover/alternate region | **TBC** |
| Communication owner | **TBC** |
| Last restore drill | **TBC** |

Until tested, assume recovery is unproven. A backup that has never been restored is a hope, not a plan.

---

## 12. Operator log template

```text
Date/time (UTC):
Operator:
Environment:
Provider/workspace:
Service(s):
Commit SHA before/after:
Change/incident:
Commands/actions:
Result:
Verification performed:
Follow-up/owner:
```

Keep the log with the release/incident record, not in the public repository if it contains sensitive operational detail.
