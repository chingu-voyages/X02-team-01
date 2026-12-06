# Portable deployment: external integrations

Use organization-owned accounts, separate development and production credentials, and an approved password manager. This guide covers a new installation from the source checkout; the release archive will include its own short startup README. The existing Render deployment is unchanged.

## 1. Configure the server and secrets

Install Docker Engine and the Compose plugin on a supported Linux host with SSH access. Use a dedicated hostname (for example `exams.example.org`), point its DNS A/AAAA records at the reachable host, and allow inbound TCP 80 and 443. Restrict SSH to authorized operators. Do not publish the database or backend ports. Ensure no other service is using 80/443. Caddy obtains and renews public TLS certificates when DNS and network reachability are correct. A subpath deployment is not validated; use a dedicated hostname.

From the repository root, create the private configuration file only if it does not already exist:

```sh
(umask 077; set -C; cp -n deploy/production.env.example .env.production)
chmod 600 .env.production
```

For each new secret (`POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, `MFA_ENCRYPTION_KEY` and, when enabling AI, `WORKER_JWT_SECRET_KEY`), independently generate a value with `openssl rand -hex 32` in a trusted shell. Do not put real values in source control, tickets, screenshots or shared logs. Set `APP_ORIGIN` to the actual HTTPS origin without a path or trailing slash. Keep the MFA key stable and back it up securely alongside the recovery procedure; changing it breaks decryption of existing TOTP enrollments. For an existing database, use the corresponding existing MFA key. Database password changes also require a coordinated PostgreSQL credential rotation; editing the environment file alone does not rotate an initialized database.

The Compose configuration derives CORS, verification and redirect URLs from `APP_ORIGIN`. The frontend targets `http://backend:8000` internally; do not set `NEXT_PUBLIC_API_URL`. Run Compose from a trusted shell without conflicting exported variables, because shell values override the env file. Do not print the expanded Compose configuration: it contains secrets.

## 2. Cloudflare R2 — question images

1. In the organization's Cloudflare dashboard enable R2 and create a dedicated production question-media bucket. Use separate buckets for development and production.
2. Attach a public HTTPS custom domain to that bucket (e.g. `media.example.org`). The `r2.dev` development endpoint is not recommended for production.
3. Create an R2 token with Object Read & Write permissions restricted to this bucket. Record the S3-compatible access key ID, secret access key and Cloudflare account ID in the organization's secret vault.
4. Set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` and `MEDIA_BASE_URL` in the private environment file. `MEDIA_BASE_URL` is the public HTTPS base, not the S3 API endpoint. Omit trailing slash.
5. After startup, use synthetic content to upload, view, replace and remove a question image; test image-bearing bulk import. Missing credentials disable image mutations, and missing public delivery configuration prevents normal image display.

Only public question-media assets belong in this bucket; never upload learner records, credentials or private documents. If transferring existing content, migrate objects preserving keys and verify database/media references and ownership before switching traffic. Database backups do not include R2 objects; plan their retention and recovery independently.

References: [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/), [R2 credentials](https://developers.cloudflare.com/r2/api/tokens/).

## 3. Resend or SMTP — registration and password recovery

For Resend, create an organization-owned account, add a sending domain, publish the DNS records supplied by the provider, and wait for verification. Create a sending-only API key scoped to that domain. Set `EMAIL_DELIVERY=resend`, `EMAIL_API_KEY` and `EMAIL_FROM` to a permitted sender. For SMTP instead, set `EMAIL_DELIVERY=smtp`, the host, port, username, password, STARTTLS setting and sender according to the provider's authenticated SMTP configuration. Verify sending-domain authorization, SPF/DKIM and an appropriate DMARC policy.

Never use console or Mailpit for real production registration: console may log verification/reset links. Verify real delivery and browser redirects using an authorized synthetic account; test registration and password recovery. Keep email provider credentials in the backend only.

References: [Resend documentation](https://resend.com/docs), [Sending key permissions](https://resend.com/changelog/new-api-key-permissions).

## 4. OpenAI — optional provisional short-answer feedback

Keep `AI_SHORT_ANSWER_ENABLED=false` and do not start the AI profile until the client approves learner-data processing, retention, model usage and spending. The rest of the application, including manual grading, works without the AI worker.

Create a client-owned OpenAI API project with billing, a restricted service-account key and model access matching the application's provider configuration. Set usage alerts and an enforced hard limit where available; a budget alert alone does not stop requests. Verify the application's own spending and rate limits in the AI worker design before activation. Store `OPENAI_API_KEY` in the private environment file (Compose injects it only into the worker). Generate a separate `WORKER_JWT_SECRET_KEY`. Never put the provider key in the frontend or web API environment.

At approved activation, set `AI_SHORT_ANSWER_ENABLED=true` and `AI_SHORT_ANSWER_START_AT` to the approved UTC timestamp (ISO 8601, e.g. `2027-01-01T12:00:00Z` is illustrative only). Do not backdate to process old answers. The API and worker use matching settings. After the API migrations are healthy, enable the worker using the `ai` profile:

```sh
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod --profile ai up -d --build --wait
```

Verify a new synthetic short answer generates provisional feedback without changing the final grade, and check usage in the provider dashboard. To disable, stop the worker, set `AI_SHORT_ANSWER_ENABLED=false`, and recreate the backend with the updated env file. In-flight calls may finish; do not delete the spending ledger.

References: [OpenAI project configuration](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform), [AI deployment runbook](jhep-194-render.md), [AI worker design](jhep-194-worker.md).

## 5. Preflight and initial startup

Confirm DNS, credentials, email transport, TLS readiness, provider ownership and backup arrangements before admitting users. Validate without printing secrets:

```sh
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod config --quiet
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod up -d --build --wait
docker compose --env-file .env.production -f compose.production.yaml -p jhep-prod ps
```

The application should be available at the configured HTTPS origin. Verify `/login`, registration, MFA, migrations, image operations and (if approved) AI. Container health is not proof that external integrations work. A fresh database needs authorized first-administrator provisioning; do not use demo seeds in production. Record the production provider/account owners, backup policy, and verification results in the handover inventory. Actual provider setup, public TLS and live recovery require operator access and are not established by this guide.
