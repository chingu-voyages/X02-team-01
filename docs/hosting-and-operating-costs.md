# Hosting requirements and operating costs

**Planning date:** 2026-12-06. USD estimates, not a purchase recommendation, binding quote or capacity certification. The Job Hackers select and own the provider, account, billing, domain and external integrations. The portable release does not require Render.

## Initial server and deployment

| Resource | Proposed starting point | Qualification |
|---|---|---|
| Host | Linux VPS, SSH, Docker Engine and Compose plugin | Kamatera or any equivalent provider; confirm architecture and build support |
| CPU / RAM | 2–4 vCPU, 4–8 GB RAM | Pilot sizing estimate; measure on the chosen server before admitting learners |
| Disk | 50–80 GB SSD | Allow for image builds, database growth, logs and temporary backup space; monitor free space |
| Network | Public TCP 80/443, restricted SSH; private DB/API/frontend ports | Public DNS and trusted TLS still require live verification |
| Database | PostgreSQL 17 in Compose, persistent named volume | Single host, no automatic failover |
| API | One Uvicorn worker initially; optional separate AI worker | Shared atomic authentication throttling is required before scaling API processes |
| Backup | Encrypted off-host database archives and independent R2 object recovery | Retention, cadence, RPO/RTO and restore owner to be approved |

The benchmark host had 12 logical CPUs and about 15 GiB RAM; the suggested VPS is not the tested hardware. Build on staging and measure peak memory, storage and CPU; scale resources if required. Maintain headroom for image builds, DB maintenance and traffic spikes. Do not assume the cheapest advertised VPS is sufficient.

## Monthly planning allowance

| Item | USD/month allowance | Basis |
|---|---:|---|
| VPS | 20–50 | Illustrative budget for a modest server, not a Kamatera quote; obtain a quote for actual CPU type, RAM, disk, region and bandwidth |
| Encrypted off-host backups | 5–15 | Budget placeholder, depends on retention, storage and transfer |
| Domain/DNS | 0–2 | Monthly equivalent of illustrative annual domain expense; existing domain may add no cost |
| Cloudflare R2 | 0 initially if within free allowances | Standard tier includes 10 GB-month, 1M Class A and 10M Class B operations monthly; charges apply above allowances |
| Transactional email | 0 or 20 | Resend Free: 3,000 emails/month and 100/day; Pro: $20/month for 50,000, no daily limit; overages extra |
| OpenAI API | 0 when disabled; usage-based when enabled | Approved project/model, actual input/output tokens and spending policy determine cost |
| Docker, PostgreSQL, Caddy | 0 separate license subscription assumed | Review applicable licenses and hosting/support costs |

Baseline planning allowance: **$25–67/month** with email and R2 within free allowances and AI disabled. With the illustrative $20 email plan: **$45–87/month**. These ranges exclude taxes, support labor, paid monitoring, AI usage and any storage/email/bandwidth overages. They are budget placeholders, not a vendor estimate. Requote before buying. The free email daily limit can be exhausted by a registration burst even with low monthly usage. Eligible nonprofits can investigate provider discounts.

For planning around 200 learners per week (not 200 simultaneously), track new account verification, password resets and retries separately from exam participation. For AI, estimate monthly eligible evaluations × average input/output token counts × current model rates, with allowance for retries; keep disabled until approval and verify application dispatch/budget controls. Provider budget alerts alone are not guaranteed hard caps.

Official pricing references (reviewed 2026-12-06; recheck at purchase): [Kamatera](https://www.kamatera.com/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/), [Resend](https://resend.com/pricing), [OpenAI](https://developers.openai.com/api/docs/pricing).

## Ownership and operating responsibilities

| Component | Required owner action before launch | Current disposition |
|---|---|---|
| VPS / DNS / HTTPS | Provision server, select region, authorize SSH, point dedicated hostname, verify public TLS | Client to confirm |
| PostgreSQL | Maintain stable secrets, monitor disk and connections, verify off-host restore | Local recovery drill passed; production unverified |
| Cloudflare R2 | Create organization-owned bucket/token and public HTTPS custom domain; retain/restore objects independently | Separate QA bucket import passed; production bucket unprovisioned or unconfirmed |
| Resend / SMTP | Own sending credentials, verify DNS, test real registration/reset | Live production delivery unverified |
| OpenAI | Own project/key, approve data handling and spending; enable explicitly | Optional; mocked reliability evidence only |
| GitHub / release | Own source and artifact access; retain version, checksum and change history | Transfer/approval pending |
| Existing Render | Confirm live inventory only if maintained as demo/staging or alternate host | Separate environment; live details not verified by this document |
| Monitoring and incident response | Assign operator and alert recipient; establish recovery targets | Pending owner approval |

Record actual server specs, plan, monthly quote, ownership, region, public origin, deployed SHA, backup schedule and alert recipients in [environment inventory](handover/environments.md) once provisioned. Do not include secret values. Check public endpoint uptime, HTTP 5xx/503, latency, CPU, RAM, disk, database connection saturation, backup freshness, email delivery and AI backlog/cost (if enabled). A single-server deployment is not highly available.

See [portable deployment](portable-deployment.md), [external integrations](docker-integrations.md), [recovery](docker-recovery.md) and [performance summary](stakeholder-performance-summary.md).
