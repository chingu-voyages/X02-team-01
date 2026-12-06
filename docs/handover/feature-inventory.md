# Feature inventory

**Baseline:** `7151880` (`origin/dev`, 2026-12-05)
**Purpose:** map every major product capability to its JHEP ticket(s), implementation, documentation and verification evidence, so an incoming owner can find, assess and extend the system.

**Status legend**

- **Implemented** — merged into the baseline, with code and at least one of: automated tests, feature documentation, browser journey. This is **not** a production sign-off.
- **Implemented, deploy verification pending** — merged, but the live environment/configuration has not been verified in this handover.
- **Open** — not merged, not complete, or explicitly deferred.

Every capability below should be treated as "deploy verification pending" until the deployment owner completes [environments](./environments.md) and runs the smoke journey.

---

## 1. Capability summary

| Area | Capabilities | State |
|---|---|---|
| Accounts and security | Registration, verification, login/logout, password reset, MFA, roles, promotion, session revocation, throttling | Implemented |
| Learner journey | Catalog, exam selection, generation, sitting, bookmarking, navigation, autosave/recovery, submission, results, history, review, journal | Implemented |
| Grading | Automatic MCQ, manual written grading, rubrics, grading permissions, history, provisional AI with per-question opt-in | Implemented; AI opt-in |
| Question bank | Authoring, versioning, review/publish workflow, images, retirement, bulk import, bulk publish | Implemented |
| Administration | Users/roles, catalog, practice exams, dashboard, reports, audit log | Implemented |
| UX and platform | Landing page, styling, frontend architecture, role identification, security hardening, concurrency/performance, load/stress suite, cleanup, CI/CD | Implemented; production capacity validation open |

---

## 2. Accounts and security

| Capability | Primary tickets | Implementation | Documentation | Verification |
|---|---|---|---|---|
| Registration with email verification | JHEP-24, JHEP-99 | `backend/app/api/v1/endpoints/auth.py`, `services/registration_service.py`, `models/email_verification_token.py`; `frontend/src/features/auth/register` | [Configuration](../configuration.md#email-delivery--jhep-24--jhep-124) | `backend/tests/test_auth.py`, `test_registration_service.py`; `frontend/e2e-auth/auth-browser.e2e.ts` |
| Password policy and reset | JHEP-124 | `services/password_reset_service.py`, `models/password_reset_token.py`; `frontend/src/features/auth/reset` | [Configuration](../configuration.md#email-delivery--jhep-24--jhep-124) | `backend/tests/test_password_reset_api.py`; auth E2E |
| Login/logout and learner sessions | JHEP-25, JHEP-207, JHEP-235 | `auth.py`, `app/api/deps.py`, `core/security.py`, `LEARNER_ACCESS_TOKEN_HOURS` | [Administrator security](../administrator-security.md) | `test_auth.py`, `test_learner_session_revocation_api.py`, `test_auth_concurrency*.py`; `frontend/e2e-auth/auth-browser.e2e.ts` |
| Mandatory administrator MFA (TOTP + recovery codes) | JHEP-109, JHEP-207 | `services/mfa_service.py`, `models/mfa.py`, `endpoints/auth.py`; `frontend/src/features/auth/security` | [Administrator security](../administrator-security.md), [Configuration](../configuration.md#multi-factor-authentication--jhep-109--jhep-207) | `test_mfa_api.py`, `test_mfa_hardening_api.py`, `test_admin_mfa_enrollment_api.py`; `frontend/e2e/admin-mfa-enrollment.e2e.ts` |
| Roles and administrator promotion | JHEP-26, JHEP-125 | `core/roles.py`, `services/admin_promotion_service.py`, `services/admin_user_service.py`, `endpoints/admin_promotion.py`; `frontend/src/features/admin/user-management` | [Administrator security](../administrator-security.md), [API contract](../CONTRACT_API_JSON.md) | `test_user_roles.py`, `test_admin_promotion_api.py`, `test_role_authorization.py`; `frontend/e2e/admin-promotion.e2e.ts` |
| Session revocation cutoffs | JHEP-207, JHEP-235 | `users.sessions_invalid_before`; dependency checks in `app/api/deps.py` | [Administrator security](../administrator-security.md#6-recovery-and-incident-handling) | `test_learner_session_revocation_api.py`, auth concurrency tests |
| Authentication throttling | JHEP-230 (Story 1) | `services/auth_throttle_service.py` used by login/MFA/registration/resend/reset | [Configuration](../configuration.md#authentication-throttling--story-1-security-review-2026-11-28) | `test_auth_throttle_*`; security hardening tests |
| Security headers and docs gating | JHEP-230 (Stories 1 and 2) | `backend/app/main.py`, `frontend/next.config.ts` | [Security review](../security-review-2026-11-28.md) | `test_security_hardening_api.py`; frontend header tests |
| OWASP Top 10 review | Security review (2026-11-28, PR #115) | Findings documented and remediated in the stories above | [Security review](../security-review-2026-11-28.md) | Documentation + corresponding tests |
| Grading permissions | JHEP-192 | `users.grade_short_answers` / `grade_essays`; `services/admin_user_service.py`, `services/manual_grading_service.py`; `permission_change_audit` | [Grading](../grading.md), [Administrator security](../administrator-security.md) | `test_manual_grading_permission_race.py`, `test_admin_users_api.py` |
| Local administrator/seed workflow | JHEP-159 | `scripts/seed_demo_admin.py`, `seed_local_admins.py`, `seed_demo_exams.py` | [Configuration](../configuration.md#local-demo-accounts--content) | `test_jhep159_admin_to_learner_workflow.py`, seed tests |

---

## 3. Learner exam journey

| Capability | Primary tickets | Implementation | Documentation | Verification |
|---|---|---|---|---|
| Category/certification catalog | Foundational catalog work, JHEP-123 design | `endpoints/categories.py`, `models/certification.py`, `models/category.py`; `frontend/src/features/categories` | [API contract](../CONTRACT_API_JSON.md) | `test_categories_api.py`, `test_certification_publication_catalog.py` |
| Practice exam selection | JHEP-126 | `endpoints/learner_practice_exams.py`, `services/published_exam_service.py`; `frontend/src/features/exams/exam-selection` | [Exam generation](../exam-generation.md) | `test_learner_published_exams.py`, `test_exam_category_selection.py` |
| Randomized generation and configuration | JHEP-32/34/36, JHEP-29 | `services/exam_service.py`; `repositories/` selection; `example/config` snapshots | [Exam generation](../exam-generation.md), [integration contract](../exam-integration-contract.md) | `test_exam_service.py`, `test_exam_api_hardening.py`, `test_exam_generation_concurrency.py` |
| Exact exam question mix (MCQ/short/essay) | JHEP-225 | `practice_exams` counts, `exam_attempts` snapshots, selection service; `frontend/src/features/admin/exam-management` | [Question mix](../JHEP-225-exam-question-mix.md) | `test_exam_question_mix_api.py`, `test_exam_question_mix_unit.py`; `frontend/e2e/exam-question-mix.e2e.ts` |
| Sitting, navigation, bookmarks, indicators | JHEP-31, JHEP-104, JHEP-105, JHEP-106, JHEP-202, JHEP-253 | `endpoints/exams.py`, `services/exam_attempt_service.py`; `frontend/src/app/exams/[attemptId]`, `frontend/src/features/exams/BookmarkQuestionButton.tsx` | [Integration contract](../exam-integration-contract.md) | `test_exam_flags.py`, `test_exam_attempt_actions.py`, `BookmarkQuestionButton.test.tsx`; `frontend/e2e/exam-navigation.e2e.ts`, `exam-flags.e2e.ts`, `exam-states.e2e.ts` |
| Autosave, durable recovery, conflict handling | JHEP-89 | `exam_attempts.recovery_revision`, resume/recovery endpoints/services; `frontend/src/lib/exam-recovery*`, `frontend/e2e/exam-recovery-final.e2e.ts` | [Exam recovery](../exam-recovery.md), [Auth stabilization](../auth-browser-stabilization.md) | `test_exam_resume.py`, `test_exam_resume_db.py`, `test_exam_db_hardening.py`; recovery E2E |
| Attempt isolation | JHEP-203 | `services/exam_attempt_service.py`, attempt schema/migration; frontend session boundaries | [Developer handoff](../developer-handoff.md) | `test_jhep203_attempt_isolation.py`, `test_jhep203_attempt_schema.py`; `frontend/e2e/exam-attempt-isolation.e2e.ts` |
| Atomic final submission | JHEP-35, JHEP-235, JHEP-248 | `services/grading_service.py`, `exam_attempt_service.py` | [Grading](../grading.md) | `test_exam_submission_atomicity.py`, `test_exam_submission_concurrency.py`, `test_exam_results_concurrency.py` |
| Automatic MCQ grading and pass/fail | JHEP-35 | `services/grading_service.py`, `models/exam_result.py`, `exam_question_grade.py` | [Grading](../grading.md) | `test_grading_service.py`, `test_grading_orchestration.py` |
| Completed exam results | JHEP-35, JHEP-37 | `endpoints/exams.py`, result/review services; `frontend/src/app/exams/[attemptId]/results` | [Completed review](../completed-exam-review.md) | `test_exams_api.py`, result tests; `frontend/e2e/completed-exam-review.e2e.ts` |
| Completed-attempt review list | JHEP-37, JHEP-216 | `services/exam_review_service.py`; `frontend/src/features/exam-review` | [Completed review](../completed-exam-review.md) | `test_exam_question_review_api.py`; completed review E2E |
| Individual question review | JHEP-72 | `endpoints/exam_question_review.py`, `services/exam_question_review_service.py`; `frontend/src/app/exams/[attemptId]/review/questions/[questionVersionId]` | [Individual review](../individual-question-review.md) | `test_exam_question_review_*`; `frontend/e2e/individual-question-review.e2e.ts` |
| Review entry from results | JHEP-73 | `services/exam_review_service.py`; `frontend/src/features/results` | [Results review entry](../jhep73-results-review-entry.md) | `test_jhep73_review_entry_api.py`, `test_jhep73_results_review_db.py`; `frontend/e2e/results-review-entry.e2e.ts` |
| Consolidated review navigation | JHEP-237 | Frontend review/results composition; legacy navigation preserved | [Completed review](../completed-exam-review.md) | `frontend/e2e/completed-exam-review.e2e.ts`; review tests |
| Attempt history | JHEP-199 | `endpoints/exams.py` history, `services/exam_attempt_service.py`; `frontend/src/features/exam-history` | [Exam history](../exam-attempt-history.md) | `test_exam_history_*`; `frontend/e2e/exam-history.e2e.ts` |
| Answer journal | JHEP-200 | `endpoints/journal.py`, `services/journal_service.py`; `frontend/src/features/answer-journal` | [Answer journal](../jhep-200-answer-journal.md), [journal E2E](../jhep-200-answer-journal-e2e.md) | `test_journal_*`; `frontend/e2e-journal/answer-journal.e2e.ts` |
| Saved questions | Journal/bookmark foundation | `models/saved_question.py`; journal UI | [Answer journal](../jhep-200-answer-journal.md) | Journal tests |

---

## 4. Grading

| Capability | Primary tickets | Implementation | Documentation | Verification |
|---|---|---|---|---|
| Automatic MCQ grading | JHEP-35 | `services/grading_service.py`; strict multi-select matching | [Grading](../grading.md) | `test_grading_service.py`, `test_grading_orchestration.py` |
| Manual grading console | JHEP-122, manual-grading queue PR #130 | `endpoints/manual_grading.py`, `services/manual_grading_service.py`; `frontend/src/features/admin/manual-grading` | [Grading](../grading.md) | `test_manual_grading_api.py`, concurrency/queue tests; frontend manual-grading tests |
| Manual grade revision history | JHEP-122, JHEP-235 | `models/manual_grade_history.py`; atomic recalculation | [Grading](../grading.md) | `test_manual_grading_*`, submission atomicity tests |
| Markdown model answers and rubrics | JHEP-121, JHEP-251 | `models/text_answer_key.py`, `rubric_criterion.py`; authoring services. Short-answer model answers are optional for manual grading and required for AI. | [Grading](../grading.md) | `test_rubric_authoring_service.py`, `test_essay_contract.py`, `test_admin_question_edit_api.py` |
| Essay responses | JHEP-120 | `question_versions.question_type`, essay response handling; frontend essay UI | [Essay acceptance](../qa/JHEP-120-essay-acceptance.md) | `test_essay_responses_db.py`, `test_essay_type_migration.py`; `frontend/e2e/essay-responses.e2e.ts` |
| Grading permissions and race handling | JHEP-192 | `services/manual_grading_service.py`, admin user service, audit | [Grading](../grading.md), [Administrator security](../administrator-security.md) | `test_manual_grading_permission_race.py` |
| Provisional AI short-answer feedback | JHEP-194 (219–224), JHEP-234, JHEP-252 | `backend/app/services/ai_grading/`, `endpoints/ai_feedback.py`, `scripts/run_short_answer_ai_worker.py`, `models/ai_*`; `question_versions.ai_assistance_enabled`; `frontend/src/features/ai-feedback` | [Feasibility](../jhep-194-ai-feasibility.md), [evaluator](../jhep-194-evaluator.md), [persistence](../jhep-194-persistence.md), [worker](../jhep-194-worker.md), [feedback API](../jhep-194-feedback-api.md), [frontend](../jhep-194-frontend.md), [screening](../jhep-194-screening.md), [QA](../jhep-194-browser-qa.md), [final QA](../jhep-194-final-qa.md), [Render](../jhep-194-render.md) | `test_short_answer_ai_*`; `frontend/e2e-ai/short-answer-ai.e2e.ts` |
| AI disable/rollback safety | JHEP-194 | Flags, worker suspension, separate tables, spending ledger | [AI Render runbook](../jhep-194-render.md) | Worker/limits tests; deploy verification pending |
| Grading concurrency and result consistency | JHEP-235, JHEP-237, JHEP-248 | Transaction/locking in grading services; concurrency tests | [Performance audit](../JHEP-248-performance-concurrency-audit.md) | `test_manual_grading_concurrency*`, `test_exam_results_concurrency.py`; Chromium concurrency E2E |

---

## 5. Question bank and content operations

| Capability | Primary tickets | Implementation | Documentation | Verification |
|---|---|---|---|---|
| Question schema and authoring | Foundational question-bank work | `models/question.py`, `question_version.py`, `answer_option.py`, `text_answer_key.py`; `services/admin_question_service.py`; `frontend/src/features/admin/question-bank` | [Question schema](../question-schema.md), [API contract](../CONTRACT_API_JSON.md) | `test_question_schema.py`, `test_admin_question_*` |
| Versioning and revision preconditions | JHEP-119, JHEP-236 | `services/question_revision.py`, `admin_question_service.py`, `admin_question_read_service.py` | [API contract](../CONTRACT_API_JSON.md), [Critical invariants](../developer-handoff.md#3-critical-invariants) | `test_admin_question_edit_api.py`, `test_admin_question_revision*`, `test_question_edit_preconditions.py` |
| Draft → review → publish/return/reject workflow | JHEP-119, JHEP-236 | `question_versions.review_status/publication_status`; review endpoints/services; `frontend/src/features/admin/question-bank` review actions | [API contract](../CONTRACT_API_JSON.md) | `test_question_rejection_feedback_api.py`, `test_admin_question_publish_api.py`, `test_admin_question_reject_api.py`; `frontend/e2e/question-review-workflow.e2e.ts` |
| Review role/permission rules | JHEP-236 | `admin_question_service.py`, endpoint dependencies | [Developer handoff](../developer-handoff.md) | `test_admin_question_*`, `test_role_authorization.py` |
| Question lock/stale-write protection | JHEP-235, JHEP-236 | `services/question_lock.py`, expected-revision checks | [Developer handoff](../developer-handoff.md) | `test_question_bank_concurrency*`, `test_admin_question_save_receipts.py` |
| Question images and R2 | JHEP-158, JHEP-165 | `services/admin_question_image_service.py`, `r2_storage.py`, `question_image_validation.py`, `models/question_image.py`; media endpoints | [Configuration](../configuration.md#cloudflare-r2-question-media--jhep-158--jhep-165--jhep-118) | `test_admin_question_image_api.py`, `test_question_image_validation.py`, `test_r2_storage.py` |
| Bulk import (XLSX staging, preview, commit) | JHEP-71, JHEP-118, JHEP-189 | `services/question_import_*`, `models/question_import_*`, import endpoints; frontend question-bank import | [Import specification v2](../question-import/SPECIFICATION-v2.md), [Configuration](../configuration.md#jhep-118-bulk-import-storage-behavior) | `test_question_import_*`; `frontend/e2e/question-import*.e2e.ts` |
| Import catalog/reference feedback | JHEP-190 | `services/question_import_catalog_service.py`, `question_import_row_validation.py`; import catalog UI | [Import specification](../question-import/SPECIFICATION-v2.md) | `test_question_import_catalog_api.py`; `frontend/e2e/question-import-catalog.e2e.ts` |
| Bulk publish imported questions | JHEP-191 | `services/question_import_publish_service.py`, `question_import_publish_api` endpoints | [Import specification](../question-import/SPECIFICATION-v2.md) | `test_question_import_publish_api.py` |
| Question retirement/unpublish | Foundational publication/retirement work | `services/question_retirement_service.py`; publication flags | [API contract](../CONTRACT_API_JSON.md) | `test_question_retirement_api.py`, `test_question_retirement_service.py` |
| Practice exam management (create/publish/delete) | JHEP-126, JHEP-225, JHEP-201 | `services/admin_practice_exam_service.py`, `endpoints/admin_practice_exams.py`; `frontend/src/features/admin/exam-management` | [API contract](../CONTRACT_API_JSON.md), [Question mix](../JHEP-225-exam-question-mix.md) | `test_admin_practice_exams_api.py`, `test_admin_practice_exam_*`, `test_jhep126_final_integration.py`; `frontend/e2e/exam-publication.e2e.ts`, `exam-deletion.e2e.ts` |
| Catalog (certifications/categories) management | JHEP-123 | `services/admin_catalog.py`-family, `endpoints/admin_catalog.py`; `frontend/src/features/admin/catalog` | [API contract](../CONTRACT_API_JSON.md) | `test_admin_category_api.py`, `test_admin_certification_api.py` |

---

## 6. Administration, reporting and audit

| Capability | Primary tickets | Implementation | Documentation | Verification |
|---|---|---|---|---|
| Admin dashboard (KPIs, review attention, completed attempts, filters) | JHEP-115, JHEP-112/113 fixes | `endpoints/dashboard.py`, `services/admin_dashboard_service.py`, `schemas/admin_dashboard.py`; `frontend/src/features/admin/dashboard` | [API contract](../CONTRACT_API_JSON.md) | `test_admin_dashboard_api.py`; dashboard frontend tests |
| Exam Performance report | JHEP-116 | Dashboard/report service and frontend reports | [API contract](../CONTRACT_API_JSON.md) | `test_admin_dashboard_api.py`; report tests |
| Question Performance report | JHEP-117 | Dashboard/report service and frontend reports | [API contract](../CONTRACT_API_JSON.md) | `test_admin_dashboard_api.py`; report tests |
| Audit log (general actions, imports, workflow) | JHEP-111 | `audit_route.py`, `services/audit_*`, `models/audit_log.py`; `frontend/src/features/admin/admin-audit` | [Audit log](../JHEP-111-audit-log.md), [bulk import audit](../JHEP-111-bulk-import-audit.md), [workflow recording](../JHEP-111-workflow-recording.md) | `test_audit_*`; `frontend/e2e-audit/admin-audit.e2e.ts` |
| Users, roles, permissions | JHEP-125, JHEP-192 | `endpoints/admin.py`, `admin_promotion.py`, services; `frontend/src/features/admin/user-management` | [Administrator security](../administrator-security.md) | `test_admin_users_api.py`, `test_admin_promotion_api.py`, `test_role_authorization.py` |
| Manual grading queue administration | JHEP-122, PR #130 | Manual grading endpoints/service + feature module | [Grading](../grading.md) | `test_manual_grading_api.py`; manual-grading frontend tests |
| Admin navigation and screens | JHEP-123, JHEP-201, JHEP-232 | App Router admin layout and feature screens | [Frontend architecture](../frontend-architecture.md) | Frontend tests; E2E navigation |
| Landing page | JHEP-129 | `frontend/src/features/landing`, `frontend/src/app/landing` | — | Landing unit/integration tests; copyright prerender fix |

---

## 7. UX, platform and quality

| Capability | Primary tickets | Implementation | Documentation | Verification |
|---|---|---|---|---|
| UI styling / Innovator-Lapis integration | JHEP-232, JHEP-195, PR #134 | Feature modules under `frontend/src/features`, shared components/styles | [Frontend architecture](../frontend-architecture.md) | Frontend tests/build; responsive E2E |
| Frontend architecture and maintainability | JHEP-233, JHEP-247 | Feature-oriented modules, shared libs/hooks | [Frontend architecture](../frontend-architecture.md), [Developer handoff](../developer-handoff.md) | Lint/typecheck/build; architecture audit script (`frontend/scripts/audit-architecture.mjs`) |
| Application stabilization | JHEP-207 | Auth/session/MFA fixes across backend/frontend | [Administrator security](../administrator-security.md) | Regression suites; browser journeys |
| Console role identification | JHEP-254 | `frontend/src/components/layouts/ConsoleRoleBadge.tsx`, `Console.tsx` | — | `ConsoleRoleBadge.test.tsx`, `Console.test.tsx` |
| Security hardening | JHEP-230 (Stories 1 and 2) | Backend headers/docs gating/throttle; frontend CSP/HSTS; dependency audit | [Security review](../security-review-2026-11-28.md), [Configuration](../configuration.md) | `test_security_hardening_api.py`; frontend tests; `npm audit` warning-only |
| Concurrency hardening | JHEP-235 | Locks, revisions, atomic transactions across auth/exam/grading/question/import | [Developer handoff](../developer-handoff.md) | Concurrency test suites |
| Question review workflow hardening | JHEP-236 | Review state machine, role rules, stale-revision protection, UI statuses | [Developer handoff](../developer-handoff.md) | Review workflow tests + E2E |
| Consolidated exam review | JHEP-237 | Results/review composition, legacy navigation compatibility | [Completed review](../completed-exam-review.md) | Review E2E + concurrency tests |
| Codebase cleanup and developer handoff | JHEP-247 | Service/module splits, runtime/dev dependency separation, logging, docs | [Developer handoff](../developer-handoff.md) | CI + full regression reported in PR |
| Performance and concurrency audit | JHEP-248 | N+1 removal, SQL aggregation, reporting index, pool config, query-count tests | [Performance audit](../JHEP-248-performance-concurrency-audit.md) | 1,974 backend, 1,683 frontend, 15 Chromium tests reported; re-run on baseline |
| Load/stress/endurance testing | JHEP-249 | Reusable `performance/` k6 scenarios, synthetic seeds, request admission control (`core/request_admission.py`) | [Load/stress audit](../JHEP-249-performance-reliability-audit.md), [runner guide](../../performance/README.md) | Local campaign passed through 200 exam VUs; 500/1,000 exceeded latency thresholds; production validation pending |
| README and project documentation | JHEP-164 | `README.md`, `docs/` | [README](../../README.md) | — |
| CI/CD pipelines | JHEP-56, JHEP-176 | `.github/workflows/ci-*.yml`, `cd-publish.yml`, `cd-deployment-status.yml` | [Environments](./environments.md#7-deployment-tracking-and-release-mechanics) | Workflow runs; live service IDs to verify |
| Deployment migration-head recovery | PR #111, JHEP-248 | Migration graph merges, head checks | [Developer handoff](../developer-handoff.md) | `test_deployment_migration_graph.py`, essay migration graph tests |

---

## 8. Ticket index

| Ticket | Area | Evidence in repository |
|---|---|---|
| JHEP-24 | Registration, verification, email foundation | Auth endpoints/services/models, migrations, configuration docs |
| JHEP-25 | Login/logout foundation | Auth endpoints, session tests |
| JHEP-26 | Roles (`learner`/`contributor`/`administrator`) | `core/roles.py`, role tests |
| JHEP-29 | Exam acceptance follow-up | [Acceptance follow-up](../jhep29-acceptance-followup.md) |
| JHEP-31 | Exam view foundation | Exam routes/components, integration contract |
| JHEP-32/34/36 | Exam flow/generation/configuration contract | [Integration contract](../exam-integration-contract.md), exam service/tests |
| JHEP-35 | Automatic MCQ grading and pass/fail | [Grading](../grading.md), grading service/tests |
| JHEP-37 | Completed exam review | [Completed review](../completed-exam-review.md), review services/E2E |
| JHEP-56 | Deployment tracking | `cd-deployment-status.yml`, configuration docs |
| JHEP-71 | Question import contract | [Import specification](../question-import/SPECIFICATION-v2.md) |
| JHEP-72 | Individual question review | [Individual review](../individual-question-review.md), endpoint/service/E2E |
| JHEP-73 | Review entry from results | [Results review entry](../jhep73-results-review-entry.md), tests/E2E |
| JHEP-89 | Exam recovery | [Exam recovery](../exam-recovery.md), recovery tests/E2E |
| JHEP-99 | Registration form compatibility | Auth UI/tests |
| JHEP-102 | Email provider decision | Configuration docs, email service |
| JHEP-104 | Flag/bookmark practice questions | Exam flag/bookmark model/endpoint/UI/E2E; terminology updated by JHEP-253 |
| JHEP-105 | Numbered question navigator | Exam navigation UI/E2E |
| JHEP-106 | Question state indicators | Exam state UI/tests |
| JHEP-109 | TOTP MFA | MFA service/models/tests/docs |
| JHEP-111 | Administrative audit log | [Audit log](../JHEP-111-audit-log.md), audit services/tests/E2E |
| JHEP-112/113 | Dashboard filter/date UX fixes | Dashboard frontend/tests |
| JHEP-115 | Admin dashboard | Dashboard endpoint/service/frontend/tests |
| JHEP-116 | Exam Performance report | Dashboard/report frontend/tests |
| JHEP-117 | Question Performance report | Dashboard/report frontend/tests |
| JHEP-118 | Bulk question import | Import services/models/endpoints, import docs/E2E |
| JHEP-119 | Question review workflow | Review statuses/services/tests |
| JHEP-120 | Essay responses | Essay question/response code, [acceptance doc](../qa/JHEP-120-essay-acceptance.md), E2E |
| JHEP-121 | Markdown rubrics/model answers | Rubric/model-answer models/services/tests |
| JHEP-122 | Manual grading | Manual grading endpoint/service/UI/tests |
| JHEP-123 | Admin/analytics design | Admin feature modules/styling, catalog/dashboard |
| JHEP-124 | Password reset | Reset service/model/endpoints/tests/docs |
| JHEP-125 | Role audit / administrator promotion | Promotion service/endpoint/audit/tests/docs |
| JHEP-126 | Publish/unpublish practice exams | Practice exam service/tests/E2E |
| JHEP-129 | Landing page | Landing feature/components/tests |
| JHEP-158 | Hosted question images | R2 service/models/config/tests/docs |
| JHEP-159 | Local demo admin workflow | Seed scripts, workflow test |
| JHEP-164 | README | `README.md` |
| JHEP-165 | Question image management | Image service/endpoints/validation/tests |
| JHEP-176 | Verified Render deployment reporting | `cd-deployment-status.yml` |
| JHEP-189 | Import workflow refinement | Import services/UI/tests |
| JHEP-190 | Import catalog reference feedback | Import catalog service/API/E2E |
| JHEP-191 | Bulk publish imported questions | Import publish service/API/tests |
| JHEP-192 | Grading permissions | User permissions, manual grading checks/audit/tests |
| JHEP-194 | AI short-answer grading epic | AI services/worker/API/UI/docs/tests |
| JHEP-195 | Exam flow design | Exam UI/styling |
| JHEP-199 | Attempt history | History endpoint/service/UI/tests/docs |
| JHEP-200 | Answer journal | Journal endpoint/service/UI/tests/docs |
| JHEP-201 | Admin exam navigation | Admin exam UI/tests |
| JHEP-202 | Question submission indicators | Exam UI/tests |
| JHEP-203 | Attempt isolation | Attempt isolation migration/service/tests/E2E |
| JHEP-207 | Application stabilization | Auth/MFA/session regression work/tests/docs |
| JHEP-216 | Completed review follow-up | [Completed review](../completed-exam-review.md) |
| JHEP-219 | AI feasibility | [AI feasibility](../jhep-194-ai-feasibility.md) |
| JHEP-220 | AI evaluator | [AI evaluator](../jhep-194-evaluator.md), evaluator tests |
| JHEP-221 | AI persistence | [AI persistence](../jhep-194-persistence.md), AI models/tests |
| JHEP-222 | AI worker / feedback API | [Worker](../jhep-194-worker.md), [feedback API](../jhep-194-feedback-api.md), tests |
| JHEP-223 | AI feedback UI | [AI frontend](../jhep-194-frontend.md), frontend tests |
| JHEP-224 | AI screening/benchmark/browser QA | [Screening](../jhep-194-screening.md), [browser QA](../jhep-194-browser-qa.md), [final QA](../jhep-194-final-qa.md), tests |
| JHEP-225 | Exact exam question mix | [Question mix](../JHEP-225-exam-question-mix.md), tests/E2E |
| JHEP-230 | Security hardening (backend/frontend stories) | Headers, docs gating, throttle, CSP, dependency audit, tests/docs |
| JHEP-232 | Styling integration | Restyled feature modules, frontend tests |
| JHEP-233 | Application state maintainability | Frontend refactors/tests |
| JHEP-234 | AI feedback state fix | AI feedback frontend/tests |
| JHEP-235 | Concurrency hardening | Locks/revisions/atomic transactions, concurrency test suites |
| JHEP-236 | Question review workflow hardening | Review state machine/UI/tests/E2E |
| JHEP-237 | Consolidated exam review | Results/review composition/tests/E2E |
| JHEP-247 | Codebase cleanup and developer handoff | Service/module splits, dependency split, logging, [developer handoff](../developer-handoff.md) |
| JHEP-248 | Performance/concurrency audit | Reporting index, aggregation, pool config, tests, [audit](../JHEP-248-performance-concurrency-audit.md) |
| JHEP-249 | Load/stress/reliability | `performance/` k6 suite, synthetic seeds, request admission control, [audit](../JHEP-249-performance-reliability-audit.md) |
| JHEP-251 | Optional short-answer model answers | Nullable `text_answer_keys.expected_answer`, authoring validation/UI, tests |
| JHEP-252 | Configurable per-question AI assistance | `question_versions.ai_assistance_enabled`, migration, AI eligibility checks, authoring UI, tests |
| JHEP-253 | Bookmark terminology/placement | `BookmarkQuestionButton.tsx`, exam card/navigation updates, tests |
| JHEP-254 | Console role identification | `ConsoleRoleBadge.tsx`, console header updates, tests |

PR-only work without a JHEP ticket in the subject includes the manual-grading queue enhancements (#130), auth/learner UI stabilization (#120), pill spacing (#134), and Render migration-head fixes (#111). Treat the PR history as the authoritative change log.

---

## 9. Not shipped / open work

| Item | State | Notes |
|---|---|---|
| Production capacity validation | Open | The local JHEP-249 suite is merged, but production-equivalent sizing, multi-worker enablement, shared throttling, real-provider AI load, monitoring, and mobile verification remain outstanding. See the [load/stress audit](../JHEP-249-performance-reliability-audit.md#production-recommendations-and-limitations) |
| Shared/distributed auth throttling | Not implemented | Current limiter is process-local; required before scaling API instances |
| Self-service MFA reset / encryption-key rotation | Not implemented | Operator-assisted recovery only |
| Administrator demotion | Not implemented in UI | Promotion is one-way in the current UI/flow |
| Full monitoring/alerting | Not implemented | Add provider metrics/alerts, log retention, worker heartbeat |
| Backend dependency lock file | Not fully pinned | Adopt a reviewed lock strategy and test upgrades |
| Media commit/refresh fault-injection | Open follow-up | See [Known follow-ups](../developer-handoff.md#4-known-follow-ups-and-deliberate-non-goals) |
| Production live deployment inventory | TBC | See [Environments](./environments.md) |

---

## 10. Verification playbook by area

Run the full gates from [Developer onboarding](./developer-onboarding.md#8-quality-gates). For targeted work:

| Area | Useful focused checks |
|---|---|
| Auth/MFA/roles | `pytest tests/test_auth*.py tests/test_mfa*.py tests/test_admin_promotion_api.py tests/test_role_authorization.py`; `frontend/e2e-auth`, `e2e/admin-mfa-enrollment.e2e.ts`, `e2e/admin-promotion.e2e.ts` |
| Exams/recovery/results | `pytest tests/test_exam*.py tests/test_grading*.py tests/test_jhep203*.py tests/test_jhep73*.py`; `frontend/e2e/exam-*.e2e.ts`, `completed-exam-review`, `individual-question-review`, `results-review-entry` |
| Manual grading | `pytest tests/test_manual_grading*.py tests/test_essay*.py tests/test_rubric*.py`; manual-grading Vitest; `e2e/essay-responses.e2e.ts` |
| AI | `pytest tests/test_short_answer_ai_*.py tests/test_weighted_ai_benchmark.py`; `frontend/e2e-ai/short-answer-ai.e2e.ts`; worker smoke test |
| Question bank/import | `pytest tests/test_admin_question_*.py tests/test_question_import_*.py tests/test_question_bank_concurrency*.py`; `frontend/e2e/question-*.e2e.ts` |
| Dashboard/reports/audit | `pytest tests/test_admin_dashboard_api.py tests/test_audit_*.py`; `frontend/e2e-audit/admin-audit.e2e.ts` |
| Security | `pytest tests/test_security_hardening_api.py tests/test_auth_throttle_*.py`; frontend header tests; `npm audit --omit=dev --audit-level=high` |
| Performance/concurrency | concurrency suites, query-count tests, reporting index migration; re-run the JHEP-248 benchmark locally |

These commands assume a disposable local environment. Never point integration, seed or E2E suites at a deployed database.

---

## 11. Adding a new feature

Use the [change cookbook](./change-cookbook.md) for the step-by-step workflow. In short: find the owning domain above, follow its existing layers and tests, preserve transaction and historical-data rules, update the contract/docs, and run the full quality gates. Do not rewrite historical attempts, final grades, audit records, or the AI ledger to make a new feature easier.
