# JHEP-225: compact save UI and exact question mix

## Scope

The learner save UI is relocated below answer/navigation controls and rendered
without the large banner. Existing save queue, API, retry, device-copy recovery,
submitted-answer locking and acknowledged Save and leave behavior are retained.

The administrator form adds Short answers and Essay questions alongside the
existing total. Multiple choice is the calculated remainder. New UI-created
exams send explicit zero written counts by default. Both NULL counts represent
an existing automatic mix, not a multiple-choice-only exam. Editing a legacy
exam requires an explicit opt-in to exact counts.

## API and persistence

Admin create/update accepts `short_answer_count` and `essay_count` together.
Both are integers from 0 to 100 or both null. A custom mix requires a valid total
and the written counts cannot exceed it. The database enforces the same
null-pair and sum constraints. The existing API total limit and configured
server maximum continue to apply.

On update, omitting both fields preserves the stored mix. Supplying both null
explicitly selects the automatic mix. An older client cannot reduce the total
below the stored written counts. Published exams must be unpublished before
editing. Existing attempts are not rewritten.

`GET /api/v1/admin/practice-exams/question-availability` requires administrator
authentication and the `certification_id` and `category_id` query parameters.
The response includes those exact IDs, counts named `multiple_choice`,
`short_answer`, `essay`, and parent publication booleans. It returns no questions,
answer keys or learner data. The frontend rejects malformed/mismatched responses
and discards stale responses after scope changes or unmount.

A structurally valid draft can be saved with insufficient questions. Publication
readiness reports per-type shortages. The learner catalog includes exact-mix
exams only when all three quotas are available. Starting an attempt checks the
saved mix under the existing exam publication lock, samples each type in one SQL
statement and shuffles the combined selection. A shortage returns HTTP 409 with
`PRACTICE_EXAM_UNAVAILABLE`; no partial attempt or type substitution is committed.
Single- and multiple-selection MC questions remain one multiple_choice pool.

The base service still verifies distinct question/version IDs and the exact
length before committing. Grading rules are unchanged: written responses require
manual review; MC-only attempts can reach final results without a human grade.

## Migration and release sequence

The additive revision `e225b1c2d3e4` adds two nullable integer columns and a CHECK
constraint to practice_exams. Existing rows remain NULL/NULL. The installer
renders its parent from the one verified local Alembic head; divergent graphs
are refused, never stamped or merged automatically.

Run local tests against an isolated database. Apply the migration before running
the new backend. Deploy the updated backend before exposing the updated frontend;
old backend workers do not enforce the new mix. Preserve the normal code review
and deployment process. No shared database reset is required or authorized.

Do not automatically downgrade a deployed database. Dropping the new columns
loses configured mixes; reverting the server to a version that ignores them can
also change future selection. Review rollback behavior before any live rollback.

## Verification matrix

| Layer | Coverage | Execution evidence |
| --- | --- | --- |
| Pure/schema | Strict counts, sum, zero and NULL distinctions, invalid values, shortages | Record gate output on PR |
| Component | Derived remainder, validation, keyboard labels, legacy opt-in, stale availability, retry, compact save controls | Record gate output on PR |
| API/SQL integration | Real routers, auth, exact selection, shortages, catalog changes, stored mix, pinned attempts, DB constraints | Record gate output on PR |
| E2E | Desktop MC-only final results; mobile mixed pending grading; autosave/refresh and responsive layout | Record gate output on PR |
| Existing regression | Publication, exam isolation, recovery, navigation, grading and remaining suites | Record gate output on PR |
| Manual | Real device, keyboard, 200% zoom, screen reader, narrow/desktop appearance | Not run by package author |

The fixture script `scripts.seed_exam_question_mix_e2e --confirm-local` creates
fresh accounts and a new mixed question bank only after the existing local DB
safety checks. The browser creates the exams through the actual admin UI.
Do not run fixture scripts against development/shared/production databases.

This document describes implementation and intended coverage, not a claim that
all application tests or deployment have passed. Attach actual results to the PR.
