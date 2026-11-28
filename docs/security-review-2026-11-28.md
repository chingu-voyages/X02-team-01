# 🔒 Security Review — OWASP Top 10 (2026-11-28)

> **Purpose:** record of the OWASP Top 10 security test performed on the Job
> Hackers Practice Exam Engine, with evidence, Burp reproduction steps and
> Jira-ready remediation stories.
> **Status:** findings only — nothing has been fixed yet; each story goes
> through the normal PO-review flow.
> **For teammates:** §2 is the PO-facing summary; §7 holds the stories to
> paste into Jira; §8 is the Burp quickstart if you want to re-run any probe.

---

## 1. Executive summary

An OWASP Top 10 (2021) review was performed on the Practice Exam Engine
(active testing against the disposable local stack, passive checks against the
deployed `dev` environment). Four findings were confirmed — **1 Medium-High,
2 Medium, 1 Low-Medium** — and six security areas came back **clean**, including
access control, password cryptography and injection safety. The highest-risk
gap is the **absence of any rate limiting or lockout on login**, which allows
online credential guessing of learner accounts at full speed. Four remediation
stories plus one low-priority consistency fix are proposed in §7.

---

## 2. For the PO — suggested stories & recommended order

Plain-language framing: what could happen if we don't act, what each story
asks for, and why this order.

| # | Story | Suggested priority | Risk if not done | Effort | Why this order |
|---|---|---|---|---|---|
| 1 | **Rate-Limit Authentication Attempts** | Highest | A learner's password can be guessed by an attacker at full internet speed — accounts, attempts and results are exposed | M | Protects every learner account; the only finding with direct account-compromise impact |
| 2 | **Add Security Response Headers** | High | Clickjacking of any app page, MIME-sniffing attacks, no downgrade protection | S | One middleware/config change protecting every page — biggest hardening per hour |
| 3 | **Disable Public API Docs in Deployed Environments** | Medium | Anyone can read the complete endpoint/schema map of the deployed API | S | A ~10-minute configuration win; do it before Story 4's deploys |
| 4 | **Upgrade Vulnerable Frontend Dependencies** | Medium | Known-disclosed vulnerabilities (DoS, info disclosure) remain exploitable | M/L | Needs coordination with JHEP-72's `package.json` — schedule after it merges |
| 5 | **Align `/auth/grading-permissions` With the Contract** | Low | None — over-restrictive behaviour vs docs; a consistency defect only | S | One decision + one line |

**Already verified safe (the floor is solid):** cross-account access control
(IDOR), password hashing (argon2/bcrypt), JWT tamper resistance, SQL-injection
resistance, XSS escaping, CORS origin restrictions, and MFA role boundaries
all passed testing — see §5.

---

## 3. Scope & methodology

- **Active testing:** local stack (`localhost:3030` frontend, `localhost:8010`
  API) — disposable database, throwaway accounts allowed.
- **Passive only:** deployed `dev` (`jhep-frontend-dev.onrender.com`,
  `jhep-backend-dev.onrender.com`) — unauthenticated GETs and header reads,
  no traffic flooding on the shared team environment.
- **Rules honoured:** no application code or configuration was modified;
  the only mutations were throwaway test records in the local DB (§8).
- **Coverage:** OWASP Top 10 (2021) — A01 access control, A02 crypto, A03
  injection, A04 design, A05 misconfiguration, A06 components, A07 authn
  failures, A08 integrity, A09 logging (review), A10 SSRF (review).

---

## 4. Findings

### 4.1 🔴 No rate limiting or lockout on login — A07 (Medium-High)

**Evidence:** 10 rapid failed logins against `POST /api/v1/auth/login`
completed in **0.5 s** — all `401`, zero `429`/`423` responses, no account
lockout. Only the password-reset flow implements a rate limit (60 s per
account). Learner accounts have **no MFA**, so an attacker can guess
passwords at full online speed; administrator accounts are protected by the
mandatory MFA policy only.

**Impact:** online brute-force / credential stuffing of learner accounts;
access to attempts, results and learning history.

**Affected:** `POST /api/v1/auth/login` (local and deployed). Same mechanism
gap applies to registration, MFA-verify and resend-verification endpoints.

**Burp reproduction:**
1. Proxy `127.0.0.1:8080`; login at `http://localhost:3030/login` with wrong
   credentials; find `POST /api/v1/auth/login` in **HTTP history**
2. Right-click → **Send to Intruder** → Positions: snipe only the password
   value in `{"email":"…","password":"§value§"}`
3. Payloads: *Runtime file* password list → Start attack
4. Observe: every request returns `401`, none throttled — a `200` response
   is trivially distinguishable → confirmation

### 4.2 🟠 Missing security response headers — A05 (Medium)

**Evidence:** responses from the local frontend, local API and the deployed
frontend carry **none** of: `Content-Security-Policy`,
`X-Frame-Options`, `X-Content-Type-Options`, `Strict-Transport-Security`,
`Referrer-Policy`. (CORS itself is configured correctly — see §5.)

**Impact:** clickjacking (UI redressing of any page), MIME-sniffing attacks,
no transport-downgrade protection for deployed visitors.

**Affected:** all HTML and JSON responses on both environments.

**Burp reproduction:**
1. Browse `http://localhost:3030` through the proxy → `GET /` in HTTP
   history → **Headers** tab: verify the absent headers
2. Repeat for `GET /api/v1/categories` (local API) and the deployed frontend
3. Clickjacking PoC: `<iframe src="http://localhost:3030/login">` renders
   the app inside a foreign frame with no block

### 4.3 🟡 Interactive API documentation exposed on the deployed backend — A05 (Low-Medium)

**Evidence:** `GET https://jhep-backend-dev.onrender.com/docs` → **HTTP 200**
with the full interactive OpenAPI UI; `/openapi.json` likewise. Any
unauthenticated visitor receives the complete endpoint/schema map.

**Impact:** free reconnaissance for attackers — every route, parameter and
auth requirement enumerated without an account.

**Affected:** the deployed API (local exposure is acceptable for development).

**Burp reproduction:**
1. Browser through the proxy → `https://jhep-backend-dev.onrender.com/docs`
2. HTTP history shows `GET /docs` and `GET /openapi.json` both `200`
   unauthenticated

### 4.4 🟡 Vulnerable frontend dependencies — A06 (Medium; 6 high, 8 moderate)

**Evidence:** `npm audit --omit=dev` reports 14 vulnerabilities in
`frontend/package.json`:

| Package | Severity | Disclosed issue |
|---|---|---|
| `next` | moderate | Information disclosure across root params via `unstable_cache` |
| `undici` | high | DoS via unbounded EventSource memory; SRI bypass |
| `zod` / `@shadcn/registry` / `shadcn` | high | Memory exhaustion validating oversized collections |
| `body-parser` | high | DoS via trailing bytes after compressed body |
| `@hono/node-server` / `hono` | moderate | Reverse-proxy path-separator bypass; ECONNRESET crash |
| `systeminformation` | high | Windows command injection (Windows-only; stack is Linux) |
| `qs` | moderate | DoS via uncaught TypeError in `stringify` |
| `fast-uri` | moderate | URI scheme spoofing; path-equivalence bypass |
| `minimatch` / `ts-morph` | moderate | DoS amplification |

The backend is **clean**: `pip-audit` on `requirements.txt` reports no known
vulnerabilities.

**Burp reproduction:** none — dependency-scan finding; the DoS-class issues
manifest as malformed-request handling rather than request manipulation.

---

## 5. Verified-clean areas

| Area | Test performed | Result |
|---|---|---|
| **A01 Access control / IDOR** | Attacker learner token against a victim's attempt: `results`, `review`, `progress`, response save, question submit, final submit; learner token on `/admin/users`, `/admin/questions`, `/admin/grading/pending`, `/admin/dashboard/*`; self grading-permissions change | Every probe **404 "Exam attempt not found"** (uniform, no leakage) or **403** — no cross-account access anywhere |
| **A02 Cryptographic failures** | Forged `alg:none` token with admin role claim; tampered-claims token; learner token on admin routes | All **401**; role is read from the database, never trusted from JWT claims; passwords hashed with `pwdlib` recommended (argon2/bcrypt) |
| **A03 Injection** | `' OR '1'='1`, `'; DROP TABLE users; --` in question-bank search, dashboard `q` and `period`; stored XSS payloads (`<script>`, `<img onerror>`, `javascript:` link) in question text, model answer and rubric criteria | SQLi strings treated as literal text (no behavior change; invalid `period` 422s); XSS payload stored verbatim as JSON only — no HTML rendering anywhere (`react-markdown` escapes; no `dangerouslySetInnerHTML`); learner delivery hides unpublished drafts |
| **CORS (A05)** | Evil-origin preflight with credentials | Origin rejected (**400**) — no wildcard despite `allow_credentials=true` |
| **A07 MFA boundaries** | Learner token on `/auth/mfa/enroll/setup` and `/verify`; enrollment-scope tokens on admin routes | **403 `MFA_NOT_AVAILABLE`**; enrollment-scope tokens cannot touch ordinary routes |

---

## 6. Observation — `/auth/grading-permissions` learner 403 vs contract

`CONTRACT_API_JSON.md` §18 documents `GET /api/v1/auth/grading-permissions`
as a "learner-safe mirror of the caller's flags (all roles)", but the route
returns **403** for learners (Story 5 below). Not a vulnerability —
over-restrictive vs the contract; needs a one-line decision.

---

## 7. Remediation stories (Jira-ready)

### Story 1 — Rate-Limit Authentication Attempts
Priority: Highest
User Story: As a platform operator, I want login attempts rate-limited and repeated failures locked out so that learner accounts cannot be brute-forced or credential-stuffed online.
Background: OWASP A07 (security test 2026-11-28): 10 failed logins completed in 0.5 s — all `401`, no throttle or lockout; only password-reset is rate-limited today. Learners have no MFA, so online credential guessing is fully viable.
Acceptance Criteria
- AC1: Repeated failed logins per email+IP are throttled with escalating cooldown (e.g., 5 failures → 60 s); the response is a generic 429 that never reveals whether the account exists.
- AC2: Successful login resets the failure counter; the lockout cannot be bypassed by rotating IPs from one session or by pacing (per-account and per-IP counters).
- AC3: Correct credentials during a lockout progress to the MFA challenge only after cooldown, without disclosing account state.
- AC4: Password-reset, registration, MFA-verify and resend-verification endpoints share the same throttle mechanism.
- AC5: Lockouts are time-bound (never permanent) and logged.
- AC6: Tests cover counter expiry, reset-on-success and enumeration-safe responses.
Scope Boundary
In: login/MFA/reset throttling. Out: CAPTCHA, WAF infrastructure, password-policy changes.
Dependencies: JHEP-24, JHEP-25, JHEP-109.

### Story 2 — Add Security Response Headers
Priority: High
User Story: As a platform operator, I want standard security headers on every response so that clickjacking, MIME-sniffing and transport-downgrade attacks are mitigated.
Background: OWASP A05: no `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, HSTS or `Referrer-Policy` on either frontend or API (verified local + deployed).
Acceptance Criteria
- AC1: Frontend (Next.js) and backend (FastAPI) emit `Content-Security-Policy` (default-src 'self'; no unsafe-inline unless documented), `X-Frame-Options: DENY` (or CSP frame-ancestors), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
- AC2: Deployed environments additionally emit `Strict-Transport-Security: max-age≥31536000; includeSubDomains`.
- AC3: CSP allows exactly the resources the app uses (self, R2 image hosts, nonce'd inline scripts) — no wildcard sources.
- AC4: All existing pages (learner exam flow, admin console, `/docs`) render and function unchanged.
- AC5: Tests assert the headers on static HTML, API JSON and error responses.
Scope Boundary
In: response-header middleware/config. Out: TLS/CDN configuration on Render, CORS policy (verified safe).
Dependencies: none blocking; verify against local and Render deployments.

### Story 3 — Disable Public API Documentation in Deployed Environments
Priority: Medium
User Story: As a platform operator, I want interactive API documentation unavailable in deployed environments so that unauthenticated users cannot enumerate endpoints and schemas.
Background: OWASP A05: `GET /docs` and `/openapi.json` return 200 unauthenticated on `jhep-backend-dev.onrender.com` — a complete free attack map.
Acceptance Criteria
- AC1: `/docs`, `/redoc` and `/openapi.json` are reachable only when `ENVIRONMENT=local`; deployed environments return 404 for all three.
- AC2: Local development keeps full documentation (no developer friction).
- AC3: The gating is configuration-driven (a single setting), not hardcoded per environment.
- AC4: Frontend functionality unaffected (the app never consumes `/openapi.json` at runtime).
- AC5: A test asserts the docs endpoints return 404 outside local.
Scope Boundary
In: docs gating. Out: authentication on docs, error-message hardening.
Dependencies: none.

### Story 4 — Upgrade Vulnerable Frontend Dependencies
Priority: Medium
User Story: As a platform operator, I want known-vulnerable frontend dependencies upgraded so that disclosed CVEs cannot be exploited in production.
Background: OWASP A06: `npm audit --omit=dev` reports 14 vulnerabilities (6 high, 8 moderate): next (cache info disclosure), undici (DoS, SRI bypass), zod/shadcn (memory exhaustion), body-parser (DoS), @hono/node-server (reverse-proxy path traversal, crash), systeminformation (Windows cmd injection), plus qs, fast-uri, minimatch, ts-morph. Backend pip-audit is clean.
Acceptance Criteria
- AC1: `npm audit --omit=dev` reports zero high/critical vulnerabilities (moderates fixed where a compatible upgrade exists; each remaining one documented with justification).
- AC2: Next.js upgraded past the disclosed cache-info-disclosure version; full frontend suite (tsc, eslint, vitest) and Playwright E2E pass after upgrade.
- AC3: No behavioral regressions in the exam flow, admin console or auth flows (CI + local smoke).
- AC4: Transitive bumps (undici, body-parser via Next) verified effective — the fixed versions actually resolve, not just declared.
- AC5: A dependency-audit step is added to CI so future regressions are caught (non-blocking warn or blocking, agreed with team).
Scope Boundary
In: dependency upgrades + CI audit step. Out: replacing shadcn/hono-based tooling, backend dependencies (clean).
Dependencies: coordinate with open PR #108 (JHEP-72) to avoid package.json conflicts — merge order matters.

### Story 5 — Align `/auth/grading-permissions` With the Contract
Priority: Low
User Story: As a developer, I want the grading-permissions mirror endpoint to match its documented contract so that integrations behave predictably.
Background: Security test observation: `CONTRACT_API_JSON.md` §18 documents `GET /auth/grading-permissions` as a "learner-safe mirror (all roles)", but the route returns 403 for learners. Not a security hole (over-restrictive), a consistency defect.
Acceptance Criteria
- AC1: A decision is recorded: relax the guard to all roles (per contract) or update the contract to contributor/administrator-only.
- AC2: Implementation and contract match; §18 updated.
- AC3: A test asserts the agreed behavior for each role.
Scope Boundary
In: one route guard or docs line + test. Out: grading-permission management flows (JHEP-192).
Dependencies: none.

---

## 8. Test footprint & Burp quickstart

**Throwaway records created in the disposable local DB (safe to delete):**

- Accounts: `sec-attacker@local.test`, `sec-victim@local.test`
  (password `SecTest1!x`, role learner)
- 1 published practice exam "Security Test Exam (throwaway)" + its category
  publication (the demo learner-journey category was published as a side
  effect of needing eligible questions)
- 1 victim attempt (in progress), 1 XSS-marker draft question

**Burp quickstart (re-run any probe):**

1. Burp Suite → Temporary project → default settings (proxy `127.0.0.1:8080`)
2. Use Burp's bundled browser (**Proxy → Open browser**) — no cert setup
3. **Target → Scope**: `localhost:3030`, `127.0.0.1:8010`
   (+ deployed hosts for passive checks)
4. Browse and authenticate normally; every request lands in **HTTP history**
5. Right-click any request → **Send to Repeater** (replay/tamper) or
   **Intruder** (the login brute-force, §4.1)
6. Keep the deployed environment passive — no Intruder traffic there
