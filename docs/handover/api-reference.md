# API reference

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Machine-readable spec:** [`docs/openapi.json`](../openapi.json)
**Narrative contract:** [CONTRACT_API_JSON.md](../CONTRACT_API_JSON.md)

The FastAPI application is the source of truth. The checked-in OpenAPI file is a snapshot generated from the application; if the two disagree, fix the snapshot in the same change.

---

## 1. View the API locally

Set `ENVIRONMENT=local` in `.env`, start the backend, then open:

| Format | URL |
|---|---|
| Swagger UI | `http://127.0.0.1:8010/docs` |
| ReDoc | `http://127.0.0.1:8010/redoc` |
| Raw OpenAPI | `http://127.0.0.1:8010/openapi.json` |

Interactive docs are intentionally disabled when `ENVIRONMENT` is not `local`.

---

## 2. Regenerate the snapshot

From `backend/` with the local environment configured:

```bash
python -m scripts.export_openapi
```

Commit `docs/openapi.json` whenever routes, schemas, parameters, or response models change.

---

## 3. Authentication

- Send `Authorization: Bearer <jwt>` for protected routes.
- The frontend obtains the JWT from `/api/v1/auth/login` or the MFA verification flow and stores it in `sessionStorage`.
- The backend validates the token and reloads the current account from PostgreSQL. A valid signature alone is not sufficient.
- Administrator routes require MFA enrollment and an MFA-verified session.
- `/health` is a liveness probe only; it does not check PostgreSQL, email, R2, MFA, or AI.

Auth-family errors under `/api/v1/auth` use:

```json
{"code": "EMAIL_TAKEN", "message": "..."}
```

Other routes generally use:

```json
{"detail": "..."}
```

Some domain routes use a structured `detail` object. Check the endpoint's contract before parsing errors.

---

## 4. Route groups

| Prefix | Purpose |
|---|---|
| `/api/v1/auth` | Registration, verification, login/logout, password reset, MFA |
| `/api/v1/categories` | Learner category catalog |
| `/api/v1/questions` | Learner question delivery |
| `/api/v1/exams` | Practice-exam discovery, sitting, recovery, submission, results, review, history |
| `/api/v1/journal` | Answer journal and saved questions |
| `/api/v1/admin` | Users, roles, promotions, dashboard, manual grading |
| `/api/v1/admin/practice-exams` | Practice-exam configuration, publication, deletion |
| `/api/v1/admin/question-imports` | Bulk import validation, catalog resolution, commit, publish |
| `/api/v1/admin/audit-logs` | Audit-log read API |
| AI feedback routes | Provisional short-answer feedback |

The detailed route inventory, payloads, and mock responses remain in [CONTRACT_API_JSON.md](../CONTRACT_API_JSON.md).

---

## 5. Contract-change checklist

When changing an API:

- [ ] Update the Pydantic request/response schema and route metadata.
- [ ] Preserve or deliberately version the error shape.
- [ ] Update the frontend client and types that consume the change.
- [ ] Add or update API tests, including unauthorized and invalid-input cases.
- [ ] Regenerate `docs/openapi.json`.
- [ ] Update the narrative contract and the owning feature document.
- [ ] Check whether the change affects audit logging, pagination, caching, or the Next.js proxy.
- [ ] Confirm no secret, internal identifier, or answer key leaks into a public response.
