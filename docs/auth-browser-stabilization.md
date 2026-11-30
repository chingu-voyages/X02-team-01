# Auth browser stabilization (checkpoint 5)

Run only against a disposable local PostgreSQL database with migrations current,
a configured local MFA encryption key, and backend/.venv installed. This suite
uses a fresh production build on port 3040 and FastAPI on port 8020; it refuses
to reuse existing servers. It does not change or reset shared accounts or CI.
The existing local seed helpers create fresh isolated test users and catalogs.

```bash
(cd backend && .venv/bin/python -m scripts.answer_journal_e2e_support --confirm-local --preflight)
(cd frontend && npm run build)
(cd frontend && JHEP_AUTH_LOCAL_CONFIRMED=1 npx playwright test --config=playwright.auth.config.ts --workers=1 --max-failures=1)
```

Install matching browser binaries with `npx playwright install chromium firefox webkit` from frontend.
Each of the eight scenarios runs on desktop Chromium, Firefox and WebKit, plus
mobile Chromium (Pixel 7) and WebKit (iPhone 13). This is engine/device emulation,
not the shipping Safari browser on macOS/iOS or an actual password manager.
Real successful auth, MFA, recovery-code replay denial and authorization use
FastAPI and PostgreSQL; failure injection is intentional browser-side interception.
The slow-request test advances the browser clock rather than waiting 90 seconds.
The storage denial test injects a write failure, then restores storage and retries.
Autofill hints and password visibility are asserted; actual OS autofill, paste,
keyboard, private browsing and cold-start behavior require deployed-device QA.
Reports and traces may include disposable credentials; keep them local and redact
before sharing. No automated test results are implied by this document.
