# Portable deployment — operator quick start

**Audience:** The Job Hackers deployment owner / incoming maintainer. **Status:** locally validated release-candidate deployment; final approval, extracted archive validation and public production launch remain separate gates.

## Installation

Use a supported Linux VPS with Docker Engine and the Compose plugin, shell access, a dedicated public hostname, and inbound TCP 80/443. Restrict SSH to authorized operators. The host provides the Linux kernel; application images contain their own Alpine/Debian userspace. The stack does not require Render. Internet access is needed to build/pull images and reach configured providers. Deployment under a URL path prefix has not been validated; use a dedicated hostname.

From a **source checkout**, run:

```sh
# Do not overwrite a pre-existing secrets file.
(umask 077; set -C; cp -n deploy/production.env.example .env.production)
chmod 600 .env.production
```

Configure the private environment file using [external integrations](docker-integrations.md). Set the real HTTPS `APP_ORIGIN`, independent database/JWT/MFA secrets, the client's R2 bucket and real mail transport. Keep AI disabled until approved. DNS must resolve to the reachable server. Do not export conflicting environment variables into the shell, since they override the file. Never print expanded Compose configuration.

```sh
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod config --quiet
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod up -d --build --wait
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod ps
```

The **planned release archive** will use `compose.yaml` as its standalone configuration and `.env` as its private environment file; use the equivalent explicit options `--env-file .env -f compose.yaml -p jhep-prod` in these commands and the linked guides. Follow the archive's README once packaging and clean-install testing are complete. Always retain the same project name when updating an installation; a changed project name can select different persistent volumes.

After the API and migrations are healthy, provision the first administrator in a trusted terminal before opening registration to learners:

```sh
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod exec backend python -m scripts.bootstrap_admin --confirm-first-admin
```

Verify account ownership and mandatory MFA enrollment. Do not use demo seed accounts in production. See [administrator setup and recovery](docker-recovery.md).

## Operating the application

- Only Caddy publishes host ports; the frontend, API and PostgreSQL communicate on the private Compose network. The API owns database migrations. The optional AI worker does not run migrations.
- Backend, frontend and worker use read-only root filesystems with temporary writable paths. PostgreSQL records and Caddy certificate/configuration state are in named persistent volumes, not in application source. R2 images are stored externally. Never remove the live volumes or run `down -v` on a real installation.
- Back up the database before upgrades, retain a matching release and stable MFA key, and protect off-host backups. Preserve R2 objects separately. Use the [recovery procedure](docker-recovery.md) to restore into a new database; do not restore over live data.
- For a release update, verify the approved commit/archive and backup first, retain the same project name, private configuration and volumes, and rebuild/recreate services. Validate migrations and application workflows after every update. Roll back application code only if the previous code is compatible with the database schema; otherwise use an authorized forward fix or isolated recovery procedure. Never downgrade migrations casually.
- Monitor disk usage, CPU/memory, database connections, failed backups, HTTP errors, TLS renewal, email delivery, and worker failures (when enabled). Alerting, retention and operator ownership are launch tasks.

## Verification and release gates

Evidence reported during JHEP-250 on 2026-12-06:

| Check | Evidence / status |
|---|---|
| Docker startup | Frontend, API and PostgreSQL healthy; migrations at `a252001a0e01` in the tested environment |
| HTTPS and service isolation | Local CA verification, HTTP 308 redirect, unauthenticated proxy request 401, API docs 404; no published backend/frontend/database ports |
| Configuration | Synthetic credential isolation; AI disabled by default; no external provider calls in that check |
| First administrator | Duplicate bootstrap refused; password hashed; first login requires MFA enrollment |
| Persistence and recovery | Synthetic admin record and migration revision survive container recreation and restore into a new database; active-target restore refused |
| Chromium regression | Initial suite 69 passed, 9 failed, 1 did not run; 8 affected UI scenarios passed after selector fixes; both question-import scenarios passed with dedicated QA R2 on candidate `72994f60a210a20e4737268aa8e836ac7c136cfb` |
| R2 portability | Successful real image-bearing import and validation-blocking scenario using separate QA credentials (2 tests, 17.7 seconds) |

The browser outcomes cover 79 distinct scenarios across multiple runs, not a single clean run on the approved final commit. Full regression, final dependency review and extracted archive testing must be recorded on the actual release candidate. JHEP-249 performance evidence is a local baseline, not a production SLA or a guarantee of capacity on a specific VPS. Public TLS, real email and optional AI operation with client-owned accounts remain unverified.

## Stakeholder launch checklist

- [ ] Final UI review and approved source commit; complete regression and archive smoke-test evidence.
- [ ] Client-owned server/domain and SSH access; DNS, firewall, public HTTPS and provider billing verified.
- [ ] Client-owned R2 bucket and scoped token; image upload, retrieval and bulk import verified with synthetic content.
- [ ] Client-owned email transport; registration verification and password reset delivered successfully.
- [ ] First administrator completes MFA; additional authorized administrator and secure recovery procedure established.
- [ ] Backup schedule, encrypted off-host retention, RPO/RTO, restore drill and named operator confirmed; stable MFA secret escrowed securely.
- [ ] Monitoring/alerts and maintenance responsibilities established; capacity tested on actual target server.
- [ ] Optional AI: approved privacy/retention/spending policy, client-owned project and worker-only credentials; otherwise keep disabled.
- [ ] Complete the [environment inventory](handover/environments.md) and [operations runbook](handover/operations-runbook.md); transfer ownership through provider access controls or a protected vault, never via source control.

A portable release is a versioned snapshot, not a restriction on future changes. Publish future fixes as new releases and preserve client data across upgrades. Do not claim production acceptance until the relevant checks above are complete.
