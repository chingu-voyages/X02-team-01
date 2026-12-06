# Change cookbook

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Purpose:** practical recipes for the changes a new maintainer is most likely to make.

Read [wiring and integrations](./wiring-and-integrations.md) first for the request flow and process boundaries. Preserve the invariants in [developer-handoff](../developer-handoff.md#3-critical-invariants).

> All commands and seeds below assume a disposable local environment. Never run tests, seeds, or migrations against deployed data without the deployment owner's approval and a verified backup.

---

## 1. Add an end-to-end feature

Use this when the change needs a new API operation and a visible UI.

**Backend**

1. Add or extend models in `backend/app/models/`.
2. Add request/response contracts in `backend/app/schemas/`.
3. Put business rules and transaction ownership in `backend/app/services/`.
4. Add the route in the owning file under `backend/app/api/v1/endpoints/`; declare authentication and role dependencies explicitly.
5. Register the router in `backend/app/api/v1/router.py` only if it is a new route group.
6. Add a migration if persistence changes.
7. Add API/service tests, including unauthorized and invalid-input cases.

**Frontend**

1. Add or extend the API client under `frontend/src/lib/`; use `apiRequest`.
2. Add shared types under `frontend/src/types/` when the contract is reused.
3. Put the screen/state in the owning `frontend/src/features/` module.
4. Add a thin route under `frontend/src/app/` that renders the feature screen.
5. Preserve session boundaries, operation locks, and stale-response guards for mutations.
6. Add component/unit tests and one browser journey if the change crosses a workflow.

**Finish**

- Update the API contract and [API reference](./api-reference.md).
- Update the relevant feature document and [feature inventory](./feature-inventory.md).
- Run the quality gates in [developer onboarding](./developer-onboarding.md#8-quality-gates).
- Confirm no secret, local token, or test data was committed.

---

## 2. Add a database table or column

From `backend/`:

```bash
alembic revision -m "describe the change"
```

Then:

1. Update the model in `backend/app/models/` and any imports in `models/__init__.py`.
2. Edit the generated revision in `backend/alembic/versions/`.
3. Use explicit constraints and indexes. Do not rely on SQLite behavior; production is PostgreSQL 17.
4. For populated tables, add columns as nullable or with a safe server default, backfill deliberately, then tighten constraints in a later step.
5. Consider historical rows: attempts, published question versions, grades, audit records, and AI data must keep their meaning.
6. Test upgrade on a disposable database with representative data.
7. Run:

```bash
alembic upgrade head
alembic heads
```

Do not edit an already-applied migration. Add a new revision. Do not use `downgrade` as the rollback plan for a production incident; use a verified backup or a forward fix.

---

## 3. Add or change a question type

Start with the contracts:

- `backend/app/models/question.py`
- `backend/app/models/question_version.py`
- `backend/app/models/answer_option.py`
- `backend/app/models/text_answer_key.py`
- `backend/app/schemas/question.py` and admin question schemas
- `docs/question-schema.md` and the import specification

Then trace every consumer:

- authoring and review services;
- import validation and commit;
- exam selection and question-mix rules;
- answer submission and grading;
- results/review rendering;
- AI screening, if the type is eligible.

Check database constraints, service-level invariants, API response shapes, and frontend rendering. Add migration, backend tests, frontend tests, and a browser journey. Update the question schema and import docs in the same change.

Do not rewrite published question versions or alter historical attempts to support a new type.

---

## 4. Change grading behavior

Identify the layer first:

| Change | Primary files |
|---|---|
| MCQ correctness, pass/fail, result recalculation | `backend/app/services/grading_service.py` |
| Manual written grading, revisions, permissions | `backend/app/services/manual_grading_service.py` |
| Rubrics and model answers | rubric/text-answer models and authoring services |
| Provisional AI feedback | `backend/app/services/ai_grading/` and the worker |

Preserve:

- server-side authorization and grading permissions;
- atomic submission/result updates;
- manual grade history;
- pinned question versions and snapshots;
- the rule that AI feedback is provisional and manual grading is authoritative;
- the per-version `ai_assistance_enabled` opt-in and the requirement for a non-empty model answer before AI evaluation.

Add focused service/API tests plus concurrency tests where the change can race. Update [grading](../grading.md), the API contract, and the feature inventory. Do not backfill historical final grades without an explicit, approved data migration.

---

## 5. Change bulk import

The import workflow is contract-first. Read [import specification v2](../question-import/SPECIFICATION-v2.md) before editing.

Typical touch points:

- `backend/app/services/question_import_parser.py`
- `backend/app/services/question_import_validation_service.py`
- `backend/app/services/question_import_row_validation.py`
- `backend/app/services/question_import_answer_validation.py`
- `backend/app/services/question_import_commit_service.py`
- `backend/app/services/question_import_publish_service.py`
- `frontend/src/features/admin/question-bank/` import screens and hooks
- `frontend/public/templates/question-bank-import-template-v2.xlsx`

Preserve preview state, issue ordering, duplicate fingerprints, role restrictions, catalog resolution, and atomic commit/publish boundaries. Add tests for valid rows, invalid rows, duplicate policy, image assets, and rollback on failure. Update the workbook template and specification when headers or rules change.

---

## 6. Add an audited administrator action

1. Define the action in `backend/app/services/audit_action_service.py`.
2. Add the endpoint under the audited admin route set.
3. Keep the business write and audit record in the intended transaction.
4. Use a stable target identifier and a result code that matches the HTTP outcome.
5. Add success, validation-failure, authorization-failure, and audit-failure tests.
6. Update [audit log](../JHEP-111-audit-log.md) and the feature inventory.

Do not move or rename an audited handler casually: the audit identity includes the endpoint's module and function name. Do not report an uncertain commit as a confirmed failure.

---

## 7. Add an email, R2, or AI integration

Follow the common pattern:

1. Add configuration to `backend/app/core/config.py` with validation and a safe disabled/missing state.
2. Add placeholders to `.env.example`; never add values.
3. Keep provider calls in a service under `backend/app/services/`.
4. Make failures explicit and safe; do not turn a provider outage into a false success or an unrelated 500.
5. Keep credentials backend- or worker-only. Never expose them to the browser.
6. Add tests for configured, missing, malformed, and provider-failure cases.
7. Document the variable names in [configuration](../configuration.md).
8. Leave live provider values to the deployment owner.

Specific boundaries:

- **Email:** registration must remain resilient if delivery fails; check the startup transport diagnostic.
- **R2:** validate image bytes and dimensions; do not delete referenced objects.
- **AI:** feedback is provisional, disabled by default, spend-limited, and separate from final grading.

---

## 8. Add or change a role or permission

1. Update `backend/app/core/roles.py` only if the role model itself changes.
2. Update database-backed checks in `backend/app/api/deps.py` and the relevant services.
3. Update the user model/migration and administrator user-management UI if persisted state changes.
4. Audit sensitive role and permission changes.
5. Add authorization tests for allowed and denied paths.
6. Update [administrator security](../administrator-security.md), the API contract, and the frontend role guards.

Never rely on hidden UI or a JWT claim alone. Re-read the current account from PostgreSQL for authorization decisions.

---

## 9. Add an environment variable or feature flag

1. Add a typed setting in `backend/app/core/config.py`.
2. Add the name to the correct `.env.example`.
3. Document behavior and local values in [configuration](../configuration.md).
4. Pass it only to the process that needs it.
5. Add tests for enabled, disabled, missing, and invalid values.
6. If it affects deployment, add a placeholder to the deployment owner's inventory.

Never use `NEXT_PUBLIC_*` for secrets. Public variables are embedded in the browser bundle.

---

## 10. Upgrade dependencies or framework versions

1. Read the release notes for the target version, especially Next.js, React, FastAPI, SQLModel, SQLAlchemy, and Alembic.
2. Upgrade in a dedicated branch. Do not combine a major upgrade with a feature change.
3. Update lock/requirements files using the repository's existing tooling.
4. Run backend and frontend quality gates, integration tests, and the browser suites.
5. Test migrations against a disposable populated database.
6. Check runtime-only behavior: Next.js proxy, standalone build, Docker images, email, R2, and AI worker startup.
7. Record breaking changes and follow-ups in the PR and relevant handover document.

Do not remove a dependency only to silence a warning unless you have verified the behavior it provides.

---

## Definition of done

A change is complete when:

- [ ] The owning domain and existing patterns were checked first.
- [ ] Authorization is enforced server-side.
- [ ] Transaction ownership and concurrency behavior are preserved.
- [ ] A migration exists if persistence changed, with one Alembic head.
- [ ] API request/response and error shapes are intentional.
- [ ] Frontend session, mutation-lock, and stale-response behavior are preserved.
- [ ] Tests cover the changed success and failure paths.
- [ ] A browser journey was added or run when a workflow changed.
- [ ] Relevant feature docs, API contract, configuration, and inventory were updated.
- [ ] Quality gates pass on the final commit.
- [ ] No secret, real credential, or deployed data was used or committed.
