import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { authenticatorCode, createUnenrolledAdministrator, localPython, type Credentials } from "../e2e/helpers/admin-mfa";
import { authSlowMs, authTimeoutMs, authTimeoutMessage, authUnavailableMessage } from "../src/features/auth/login/auth-request";

const loginApi = "**/api/v1/auth/login";
const verifyApi = "**/api/v1/auth/mfa/verify";
const tokenKey = "jhep_auth_token";
const storageMessage = "Your browser could not save your sign-in session. Allow session storage and try signing in again.";
const signIn = (page: Page) => page.getByRole("button", { name: "Sign in", exact: true });
const email = (page: Page) => page.getByLabel("Email address");
const password = (page: Page) => page.getByLabel("Password", { exact: true });
const hasSession = (page: Page) => page.evaluate((key) => Boolean(sessionStorage.getItem(key)), tokenKey);

function learner(): Credentials {
  return JSON.parse(localPython(["-m", "scripts.seed_navigation_e2e", "--confirm-local", "--mode", "immediate"])) as Credentials;
}

type StaffFixture = {
  administrator: Credentials & { totp_secret: string };
  contributor: Credentials;
};
function staff(): StaffFixture {
  return JSON.parse(localPython(["-m", "scripts.seed_exam_publication_e2e", "--confirm-local"])) as StaffFixture;
}

async function prepare(page: Page, credentials: Credentials) {
  await page.goto("/login");
  await expect(signIn(page)).toBeEnabled();
  await email(page).fill(credentials.email);
  await password(page).fill(credentials.password);
}

async function expectSession(page: Page, destination: string) {
  await expect(page).toHaveURL((url) => url.pathname === destination);
  await expect.poll(() => hasSession(page)).toBe(true);
}

async function expectRecovery(page: Page, message: string) {
  await expect(page.getByText(message, { exact: true })).toBeVisible();
  await expect(signIn(page)).toBeEnabled();
  await expect.poll(() => hasSession(page)).toBe(false);
}

async function expectNoOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

test.describe("Cross-browser authentication stabilization", () => {
  test("real learner login, invalid credentials, password visibility, autofill hints and session reload", async ({ page }) => {
    const credentials = learner();
    await prepare(page, credentials);
    await expect(email(page)).toHaveAttribute("autocomplete", "username");
    await expect(password(page)).toHaveAttribute("autocomplete", "current-password");
    await expectNoOverflow(page);
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password(page)).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password(page)).toHaveAttribute("type", "password");
    await password(page).fill("Incorrect!FixturePassword");
    await signIn(page).click();
    await expectRecovery(page, "Invalid email or password");
    // Existing fixture includes punctuation, with no URL or form encoding of the password.
    await password(page).fill(credentials.password);
    await password(page).press("Enter");
    await expectSession(page, "/categories");
    await page.reload();
    await expectSession(page, "/categories");
    await page.goto("/history");
    await expect(page.getByRole("heading", { name: "My History" })).toBeVisible();
    await expectNoOverflow(page);
  });

  test("network rejection, gateway failure and malformed success recover without raw browser errors", async ({ page }) => {
    const credentials = learner();
    await prepare(page, credentials);
    await page.route(loginApi, (route) => route.abort("failed"), { times: 1 });
    await signIn(page).click();
    await expectRecovery(page, authUnavailableMessage);
    await page.route(loginApi, (route) => route.fulfill({ status: 502, contentType: "text/html", body: "Bad gateway" }), { times: 1 });
    await signIn(page).click();
    await expectRecovery(page, authUnavailableMessage);
    await page.route(loginApi, (route) => route.fulfill({ status: 504, contentType: "text/plain", body: "Gateway timeout" }), { times: 1 });
    await signIn(page).click();
    await expectRecovery(page, authTimeoutMessage);
    await page.route(loginApi, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html>Backend starting</html>" }), { times: 1 });
    await signIn(page).click();
    await expectRecovery(page, authUnavailableMessage);
    await page.route(loginApi, (route) => route.fulfill({ status: 200, json: { access_token: "invalid-response" } }), { times: 1 });
    await signIn(page).click();
    await expectRecovery(page, authUnavailableMessage);
    await expect(page.getByText("The string did not match the expected pattern.", { exact: true })).toHaveCount(0);
    await signIn(page).click();
    await expectSession(page, "/categories");
  });

  test("slow and stalled login shows status, times out once, and permits a real retry", async ({ page }) => {
    const credentials = learner();
    await prepare(page, credentials);
    await page.clock.install();
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    let requests = 0;
    await page.route(loginApi, async (route) => {
      requests += 1;
      await blocked;
      await route.abort().catch(() => undefined);
    });
    try {
      await Promise.all([page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/v1/auth/login"), signIn(page).click()]);
      await expect(page.getByRole("button", { name: "Signing in...", exact: true })).toBeDisabled();
      await page.clock.fastForward(authSlowMs + 100);
      await expect(page.getByText(/This is taking longer than expected/)).toBeVisible();
      await page.clock.fastForward(authTimeoutMs);
      await expectRecovery(page, authTimeoutMessage);
      expect(requests).toBe(1);
    } finally {
      release();
      await page.unroute(loginApi);
    }
    await signIn(page).click();
    await expectSession(page, "/categories");
  });

  test("a denied session-storage write is explained and retry succeeds after storage is restored", async ({ page }) => {
    const credentials = learner();
    await prepare(page, credentials);
    await page.evaluate((key) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (this: Storage, name: string, value: string) {
        if (this === window.sessionStorage && name === key) throw new DOMException("Test storage denial", "SecurityError");
        return original.call(this, name, value);
      };
      window.addEventListener("restore-auth-test-storage", () => { Storage.prototype.setItem = original; }, { once: true });
    }, tokenKey);
    await signIn(page).click();
    await expectRecovery(page, storageMessage);
    await page.evaluate(() => window.dispatchEvent(new Event("restore-auth-test-storage")));
    await signIn(page).click();
    await expectSession(page, "/categories");
  });

  test("real contributor sign-in reaches the contributor workspace", async ({ page }) => {
    await prepare(page, staff().contributor);
    await signIn(page).click();
    await expectSession(page, "/admin/questions");
  });

  test("an unenrolled administrator is routed to Account Security, not granted a full session", async ({ page }) => {
    await prepare(page, createUnenrolledAdministrator());
    await signIn(page).click();
    await expectSession(page, "/account/security");
    const token = await page.evaluate((key) => sessionStorage.getItem(key), tokenKey);
    const denied = await page.request.get("/api/v1/admin/questions", { headers: { Authorization: `Bearer ${token}` } });
    expect([401, 403]).toContain(denied.status());
  });

  test("real administrator TOTP remains required after an interrupted verification request", async ({ page }) => {
    const credentials = staff().administrator;
    await prepare(page, credentials);
    await signIn(page).click();
    await expect(page.getByRole("heading", { name: "Two-factor verification" })).toBeVisible();
    await expect.poll(() => hasSession(page)).toBe(false);
    await expectNoOverflow(page);
    const code = page.getByLabel("Authenticator code");
    const verify = page.getByRole("button", { name: "Verify", exact: true });
    await code.fill(authenticatorCode(credentials.totp_secret));
    await page.route(verifyApi, (route) => route.abort("failed"), { times: 1 });
    await verify.click();
    await expect(page.getByText(authUnavailableMessage, { exact: true })).toBeVisible();
    await expect(verify).toBeEnabled();
    await expect.poll(() => hasSession(page)).toBe(false);
    await code.fill(authenticatorCode(credentials.totp_secret));
    await verify.click();
    await expectSession(page, "/admin/questions");
  });

  test("a real administrator recovery code establishes a session and cannot be reused", async ({ page }) => {
    const credentials = createUnenrolledAdministrator();
    const login = await page.request.post("/api/v1/auth/login", { data: credentials });
    expect(login.status()).toBe(200);
    const restricted = await login.json() as { access_token: string; mfa_enrollment_required: boolean };
    expect(restricted.mfa_enrollment_required).toBe(true);
    const headers = { Authorization: `Bearer ${restricted.access_token}` };
    const setup = await page.request.post("/api/v1/auth/mfa/enroll/setup", { headers });
    expect(setup.status()).toBe(200);
    const { secret } = await setup.json() as { secret: string };
    const enrollment = await page.request.post("/api/v1/auth/mfa/enroll/verify", { headers, data: { code: authenticatorCode(secret) } });
    expect(enrollment.status()).toBe(200);
    const { recovery_codes: recoveryCodes } = await enrollment.json() as { recovery_codes: string[] };
    expect(recoveryCodes.length).toBeGreaterThan(0);
    await prepare(page, credentials);
    await signIn(page).click();
    await page.getByRole("button", { name: "Lost your device? Use a recovery code" }).click();
    await page.getByLabel("Recovery code").fill(recoveryCodes[0]);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expectSession(page, "/admin/questions");
    const next = await page.request.post("/api/v1/auth/login", { data: credentials });
    expect(next.status()).toBe(200);
    const challenge = await next.json() as { access_token: string; mfa_required: boolean };
    expect(challenge.mfa_required).toBe(true);
    const replay = await page.request.post("/api/v1/auth/mfa/verify", {
      headers: { Authorization: `Bearer ${challenge.access_token}` },
      data: { code: recoveryCodes[0], recovery_code: true },
    });
    expect(replay.ok()).toBe(false);
  });
});

const logoutApi = "**/api/v1/auth/logout";

async function currentSession(page: Page) {
  const token = await page.evaluate((key) => sessionStorage.getItem(key), tokenKey);
  if (!token) throw new Error("Expected an authenticated browser session");
  return token;
}

async function expectUnchangedSession(page: Page, token: string) {
  // Compare inside the browser so failure messages never expose fixture tokens.
  await expect.poll(() => page.evaluate(
    ({ key, expected }) => sessionStorage.getItem(key) === expected,
    { key: tokenKey, expected: token },
  )).toBe(true);
}

async function logOut(page: Page) {
  if (await page.evaluate(() => !matchMedia("(min-width: 1024px)").matches)) {
    await page.getByRole("button", { name: "Open navigation menu", exact: true }).click();
  }
  await page.getByRole("button", { name: "Log Out", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/login");
  await expect.poll(() => hasSession(page)).toBe(false);
  await expect(signIn(page)).toBeEnabled();
}

// Obtain a real backend response, then explicitly gate its delivery to the
// browser. The next request is not intercepted. No sleeps or fake tokens.
async function holdAuthResponse(page: Page, pattern: string) {
  let heldRequest: Request | undefined;
  let status: number | undefined;
  let terminal: "finished" | "failed" | undefined;
  let delivered = false;
  let release!: () => void;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const done = new Promise<void>((resolve) => { finish = resolve; });
  const onFinished = (request: Request) => {
    if (request === heldRequest) terminal = "finished";
  };
  const onFailed = (request: Request) => {
    if (request === heldRequest) terminal = "failed";
  };
  page.on("requestfinished", onFinished);
  page.on("requestfailed", onFailed);

  const handler = async (route: Route) => {
    heldRequest = route.request();
    try {
      const response = await route.fetch({ timeout: 15_000, maxRedirects: 0 });
      status = response.status();
      await gate;
      try {
        await route.fulfill({ response });
        delivered = true;
      } catch {
        // Abandoning a page operation may cancel its underlying request.
        // The test still requires a terminal browser request event.
      }
    } catch {
      status = -1;
      await route.abort().catch(() => undefined);
    } finally {
      finish();
    }
  };
  await page.route(pattern, handler, { times: 1 });
  return {
    async expectHeld() {
      await expect.poll(() => status).toBe(200);
    },
    async deliver() {
      release();
      await done;
      await expect.poll(() => terminal).toBeDefined();
      return { delivered, terminal };
    },
    async dispose() {
      release();
      await page.unroute(pattern, handler);
      if (heldRequest) await done;
      page.off("requestfinished", onFinished);
      page.off("requestfailed", onFailed);
    },
  };
}

test.describe("JHEP-235 authentication session isolation", () => {
  test("independent tabs preserve different accounts when one signs out", async ({ page, context }) => {
    const learnerCredentials = learner();
    const contributorCredentials = staff().contributor;
    await prepare(page, learnerCredentials);
    await signIn(page).click();
    await expectSession(page, "/categories");
    const learnerToken = await currentSession(page);

    const other = await context.newPage();
    try {
      await prepare(other, contributorCredentials);
      await expect.poll(() => hasSession(other)).toBe(false);
      await signIn(other).click();
      await expectSession(other, "/admin/questions");
      const contributorToken = await currentSession(other);
      expect(contributorToken !== learnerToken).toBe(true);
      await expectUnchangedSession(page, learnerToken);

      await logOut(page);
      await expectUnchangedSession(other, contributorToken);
      await other.reload();
      await expectSession(other, "/admin/questions");
      await expectUnchangedSession(other, contributorToken);
      await expect.poll(() => hasSession(page)).toBe(false);
    } finally {
      await other.close();
    }
  });

  test("abandoned login cannot replace a newer account after client navigation", async ({ page }) => {
    const first = learner();
    const second = staff().contributor;
    await prepare(page, first);
    const held = await holdAuthResponse(page, loginApi);
    try {
      await signIn(page).click();
      await held.expectHeld();
      await expect(page.getByRole("button", { name: "Signing in...", exact: true })).toBeDisabled();
      await page.getByRole("link", { name: "Forgot your password?", exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/forgot-password");
      await page.getByRole("link", { name: "Back to sign in", exact: true }).click();
      await expect(signIn(page)).toBeEnabled();
      await email(page).fill(second.email);
      await password(page).fill(second.password);
      await signIn(page).click();
      await expectSession(page, "/admin/questions");
      const token = await currentSession(page);

      const late = await held.deliver();
      expect(late.delivered || late.terminal === "failed").toBe(true);
      await expectUnchangedSession(page, token);
      await expectSession(page, "/admin/questions");
      await page.reload();
      await expectSession(page, "/admin/questions");
      await expectUnchangedSession(page, token);
    } finally {
      await held.dispose();
    }
  });

  test("delayed logout response cannot clear a subsequently signed-in account", async ({ page }) => {
    const first = learner();
    const second = staff().contributor;
    await prepare(page, first);
    await signIn(page).click();
    await expectSession(page, "/categories");
    const firstToken = await currentSession(page);

    const held = await holdAuthResponse(page, logoutApi);
    try {
      await logOut(page);
      await held.expectHeld();
      await email(page).fill(second.email);
      await password(page).fill(second.password);
      await signIn(page).click();
      await expectSession(page, "/admin/questions");
      const secondToken = await currentSession(page);
      expect(secondToken !== firstToken).toBe(true);

      const late = await held.deliver();
      expect(late.delivered).toBe(true);
      expect(late.terminal).toBe("finished");
      await expectUnchangedSession(page, secondToken);
      await page.reload();
      await expectSession(page, "/admin/questions");
      await expectUnchangedSession(page, secondToken);
    } finally {
      await held.dispose();
    }
  });
});
