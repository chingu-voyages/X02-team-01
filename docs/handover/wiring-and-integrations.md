# Wiring and integrations

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Purpose:** explain how requests, authentication, persistence, and optional providers connect, and where to wire a new capability.

This describes the application contract. Live URLs, provider workspaces, production values, backups, and deployment mechanics belong to the deployment owner and are recorded in [environments](./environments.md) and the [operations runbook](./operations-runbook.md).

---

## 1. Request path

```mermaid
flowchart LR
    Browser[Browser] -->|Same-origin /api/v1/*| Proxy[Next.js runtime proxy]
    Proxy -->|BACKEND_PROXY_TARGET| API[FastAPI]
    API --> Deps[Auth/RBAC/MFA dependencies]
    Deps --> Service[Services and transaction boundary]
    Service --> DB[(PostgreSQL)]
    API --> R2[Cloudflare R2]
    Worker[Optional AI worker] --> DB
    Worker --> Provider[OpenAI]
    API --> Mail[Console / Mailpit / SMTP / Resend]
    Browser -->|Public HTTPS image URLs| R2
```

The Next.js app never calls a public backend hostname from the browser. Browser requests go to the same origin under `/api/v1/*`; the catch-all route in `frontend/src/app/api/v1/[...path]/route.ts` forwards them to `BACKEND_PROXY_TARGET` at request time. Do not replace this with a build-time rewrite or `NEXT_PUBLIC_API_URL`.

FastAPI applies process-local admission control to every `/api/v1` route through `backend/app/core/request_admission.py`. The async slot count is based on the database pool and capped at 20 per runtime; a request that waits more than five seconds gets `503` with `SERVER_BUSY` and `Retry-After: 1`. This is not a distributed limit, so multi-worker or multi-instance deployment still needs shared throttling.

---

## 2. Authentication and authorization

- The frontend stores the JWT in `sessionStorage` under `jhep_auth_token` (`frontend/src/features/auth/AuthProvider.tsx`).
- `apiRequest` in `frontend/src/lib/api-client.ts` adds `Authorization: Bearer <token>` and sends requests to `/api/v1/*`.
- The backend validates the JWT, reloads the current user from PostgreSQL, checks `sessions_invalid_before`, and enforces MFA scope in `backend/app/api/deps.py`.
- `require_roles(...)` checks the database-backed role, not a hidden button or client-side claim.
- Administrators require MFA enrollment and an MFA-verified token. Enrollment-only tokens are accepted only by the MFA enrollment/status endpoints.
- Authentication errors under `/api/v1/auth` use a top-level `{"code","message"}` shape. Other endpoints use FastAPI's normal `{"detail": ...}` shape.
- The Next.js proxy gives login and MFA verification a 75-second deadline and forwards safe `502`/`504`/`499` errors. Do not add token, header, query, or password logging to the proxy.

When adding an endpoint, declare the correct dependency (`get_current_user`, `get_authenticated_subject`, `require_contributor_or_administrator`, or `require_administrator`). Frontend route guards are usability only; the API is authoritative.

---

## 3. Backend layers and transaction ownership

| Layer | Location | Responsibility |
|---|---|---|
| HTTP | `backend/app/api/v1/endpoints/` | Routes, request dependencies, status codes, response models |
| Dependencies | `backend/app/api/deps.py` | Authentication, roles, MFA, current user |
| Schemas | `backend/app/schemas/` | Request/response validation and public contracts |
| Services | `backend/app/services/` | Business rules and transaction coordination |
| Repositories | `backend/app/repositories/` | Query/selection abstractions where they already exist |
| Models | `backend/app/models/` | Persisted SQLModel tables and relationships |
| Database | `backend/app/db/session.py` | Engine and request-scoped session |
| Migrations | `backend/alembic/versions/` | Versioned schema changes |

Keep HTTP concerns in endpoints and business rules in services. Do not independently commit inside an audited or multi-step operation. If a service is responsible for a transaction, it owns the commit and the endpoint must not commit again.

---

## 4. Database and migrations

- PostgreSQL is the durable source of truth. `SQLModel`/SQLAlchemy provides access; Alembic owns schema changes.
- The API container runs `alembic upgrade head` before starting Uvicorn. The AI worker uses the same image but must **not** run migrations.
- Avoid concurrent migration runs when more than one API process starts.
- Do not use `alembic downgrade` as a casual rollback. Many revisions are not safely reversible; prefer rolling forward or restoring a verified backup.
- The schema has historical and concurrency-sensitive records. Preserve pinned question versions, exam attempt snapshots, final grades, audit records, and the AI spending ledger.

Create a migration from `backend/`:

```bash
alembic revision -m "describe the change"
alembic upgrade head
alembic heads
```

Review the generated revision before applying it. Check the `down_revision`, data backfill, indexes, constraints, and whether the change is safe on a populated database.

---

## 5. Email

`EMAIL_DELIVERY` selects the transport:

| Value | Use |
|---|---|
| `console` | Local/CI default; logs the verification link |
| `mailpit` | Local SMTP catcher; inspect mail at `http://127.0.0.1:8025` |
| `smtp` | Real external SMTP transport |
| `resend` | Resend HTTPS API |

Registration verification and password reset use `FRONTEND_BASE_URL` for browser redirects. Email delivery is resilient: a failed send must not turn registration into a 500. The backend logs a startup diagnostic identifying a misconfigured transport; check that first when mail is missing.

Never put email credentials in `NEXT_PUBLIC_*`, logs, tickets, screenshots, or documentation.

---

## 6. Question images and R2

- `MEDIA_BASE_URL` is the public HTTPS base used to build image URLs.
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET_NAME` are backend-only write credentials.
- `MAX_QUESTION_IMAGE_BYTES` and `MAX_QUESTION_IMAGE_PIXELS` bound uploads.
- Image validation checks bytes and dimensions. Do not trust the file extension or browser-supplied content type.
- R2 is for immutable question media. Do not delete or overwrite objects without verifying database references.
- The frontend renders public image URLs; it never receives R2 write credentials.

---

## 7. Optional AI grading worker

The worker is a separate process using the same image and database:

```bash
python -m scripts.run_short_answer_ai_worker --run
```

It processes committed short-answer responses outside the web request path. Keep these boundaries:

- AI feedback is **provisional**. Manual grading remains authoritative.
- Do not run migrations from the worker.
- Activation requires matching API/worker flags and a valid start timestamp.
- Each short-answer version must opt in with `ai_assistance_enabled`; it must also be approved and have a non-empty model answer. The model answer is optional for manual grading but required for AI.
- The worker reserves claims and budget before provider calls; interrupted claims are not automatically retried by the current implementation.
- Spend limits and provider keys are worker-only concerns. Never expose them to the frontend.
- Keep AI disabled or suspended until explicitly approved.

The detailed design is in [AI worker](../jhep-194-worker.md), with deployment guidance in [AI Render runbook](../jhep-194-render.md).

---

## 8. Audit wiring

Audited administrator actions are explicitly registered in `backend/app/services/audit_action_service.py` and executed through `backend/app/api/audit_route.py`.

- The audit identity includes the endpoint's module and function name. Do not casually move or rename an audited handler.
- The business write and audit record must share the intended transaction boundary.
- An uncertain commit must never be reported as a confirmed failure or used to fabricate an audit result.
- New audited actions need a registered action spec, a stable target identifier, tests for success and failure, and a documentation update.

See [audit log](../JHEP-111-audit-log.md) before changing audit behavior.

---

## 9. Adding an environment variable or feature flag

1. Add the setting to `backend/app/core/config.py` with a safe default and validation.
2. Add a placeholder to the appropriate `.env.example`; never add a secret value.
3. Document it in [configuration](../configuration.md).
4. Pass it to the correct process only: backend, frontend server, or AI worker.
5. Add tests for behavior when enabled, disabled, missing, or malformed.
6. Record the value in the deployment owner's environment inventory, not in this application guide.

Do not expose server credentials through `NEXT_PUBLIC_*`. A public variable is compiled into the browser bundle.

---

## 10. Deployment boundary

This guide defines the **code-side contract**: variable names, process boundaries, request paths, and required behavior. It does not define the live environment.

The deployment owner must confirm:

- real service names, URLs, regions, plans, and service IDs;
- production database, R2 bucket, email provider, and AI project;
- DNS/TLS, backups, restores, secret rotation, monitoring, and billing;
- which commit is actually deployed and whether the worker is running.

Do not infer live state from `render.yaml`, the README, or historical workflow files. They currently disagree. See [environments](./environments.md) and the [operations runbook](./operations-runbook.md).
