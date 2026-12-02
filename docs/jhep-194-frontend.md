# JHEP-223 — Provisional short-answer feedback UI

The same read-only panel is used by the learner exam, completed question review,
and authorized manual review. It never changes navigation, response saving,
manual scores, pass/fail or grade submission. No essays or objective questions
mount the panel. The backend alone determines feedback visibility.

The browser uses the existing authenticated same-origin API proxy. Pending and
processing feedback is read at most six times per mounted scope, five seconds
apart; each GET has an eight-second client timeout. Navigation or token changes
abort old requests and hide old results. Manual refresh only reads stored state.
Provider errors, missing feedback, and stopped workers do not block learners.
Render strings as React text, never HTML or Markdown. Reviewer breakdown names
come from the existing authorized rubric, not generated text. Final human grades
remain in their existing UI and are not populated from AI suggestions.

## Configuration (backend only)

The repository root `.env.example` documents three optional settings. The real
`.env` is ignored by Git. The web service needs only `AI_SHORT_ANSWER_ENABLED`
and `AI_SHORT_ANSWER_START_AT`; the independent worker also requires
`OPENAI_API_KEY`. Both currently read their process environment directly;
adding values to `.env` alone is not enough when running directly from a shell.
Set the values in the respective local process configuration or Render service
environment when explicitly approved. Never put the key in the frontend,
source control, screenshots, command history, or a shared environment group.
Keep the worker stopped and the flag false until release approval; changing
process environment requires restarting the affected service. An explicit UTC
activation watermark is mandatory, and must not backfill historical answers.
No paid provider calls are needed for this checkpoint.

## Verification

From frontend: `npx vitest run src/features/ai-feedback`, then `npm run lint`,
`npx tsc --noEmit`, `npx vitest run`, and `npm run build`. Complete targeted
Playwright checks for immediate/deferred, learner and reviewer flows on mobile
and desktop, including navigation and permission revocation, before release.
