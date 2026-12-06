# The Job Hackers — Practice Exam Engine

## Install

Requires a Linux server with Docker Engine, Docker Compose v2, shell access, Internet access, a dedicated DNS hostname, and reachable TCP ports 80/443. Start with 2–4 vCPU and 4–8 GB RAM, then validate actual capacity. This is a source-inclusive release; Docker downloads base images and dependencies during the build. See `RELEASE_INFO.txt` for the source revision. Use a new directory for each extraction.

Before extraction, verify the archive against its separately supplied `.sha256` file (`sha256sum -c <archive>.sha256`). Extract into a private parent directory using `tar --same-permissions -xzf /path/to/archive.tar.gz -C /path/to/new-directory` (create the destination first). Preserve packaged source permissions for non-root container users. After extraction, run `sha256sum -c MANIFEST.sha256` from this directory. Checksums detect corruption; obtain the archive/checksum from a trusted release channel.

1. Create the configuration file (only if absent):

   ```sh
   (umask 077; set -C; cp -n .env.example .env)
   chmod 600 .env
   ```

2. Edit `.env`: set `APP_ORIGIN` to the real HTTPS origin (no path/trailing slash), generate independent database/JWT/MFA secrets using `openssl rand -hex 32`, and configure organization-owned R2 and real email credentials. Keep AI disabled until approved. See [external integrations](docs/docker-integrations.md). Do not export conflicting shell variables; they override `.env`. Never publish this file or print expanded Compose configuration. Restrict access to this directory and Docker administration.
3. Point DNS at the server, allow ports 80/443, restrict SSH and keep learner access restricted until provisioning is complete. Start with the same project name on every deployment/update:

   ```sh
   docker compose -p jhep-prod config --quiet
   docker compose -p jhep-prod up -d --build --wait
   docker compose -p jhep-prod ps
   ```

4. Create the first administrator interactively before opening registration:

   ```sh
   docker compose -p jhep-prod exec backend python -m scripts.bootstrap_admin --confirm-first-admin
   ```

   Sign in at the configured HTTPS domain and enroll MFA. Test registration/reset emails, image upload/import, and a synthetic exam journey. Do not use demo seeds on production. Public TLS requires correct DNS and reachability. No path-prefix deployment is validated.

## Operate and update

PostgreSQL and Caddy state live in named Docker volumes; question images live in R2. Never use `down -v` on a real installation. Keep the project name, `.env`, volumes and stable MFA key when upgrading; back up before migrations. Run `bash deploy/backup-db.sh .env jhep-prod /secure/existing/backup-directory/backup.dump` to create a database backup. See [recovery](docs/docker-recovery.md) for restore into a new database and off-host retention. Rebuild from the approved release and verify migrations after updates; schema-incompatible rollback requires an authorized recovery plan.

- [Portable deployment and launch gates](docs/portable-deployment.md) (source-checkout commands use `--env-file .env.production -f compose.production.yaml`; in this archive use `--env-file .env -f compose.yaml` instead).
- [External integrations](docs/docker-integrations.md), including optional AI activation.
- [Developer handover](docs/HANDOVER.md) and [operations runbook](docs/handover/operations-runbook.md).
- [Hosting and operating costs](docs/hosting-and-operating-costs.md) and [performance evidence](docs/stakeholder-performance-summary.md).

The original repository README is preserved as `README.source.md`; development instructions are for the Git checkout, not this production Compose file. Production account ownership, live server sizing, public TLS, monitoring, real email and final acceptance must be confirmed by the deployment owner. This package contains no intended production data or credentials; do not add them to release artifacts.
