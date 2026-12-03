import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect, test, type Locator, type Page, type Response } from "@playwright/test";
import type { AdminPracticeExam } from "../src/types/admin-practice-exam-api.types";

type Administrator = { email: string; password: string; totp_secret: string };
type Fixture = {
  administrator: Administrator;
  certification_id: string;
  category_id: string;
  exam_name: string;
};
type AuthHeaders = { Authorization: string };
type ReviewedExam = AdminPracticeExam & { configuration_token: string };

const base = "/api/v1/admin/practice-exams";
const backend = path.resolve(process.cwd(), "../backend");
const conflictCode = "PRACTICE_EXAM_CONFIGURATION_CONFLICT";

function python(args: string[], input?: string): string {
  const executable = path.join(backend, process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python");
  const result = spawnSync(executable, args, { cwd: backend, env: process.env, encoding: "utf8", timeout: 60_000, input });
  if (result.error || result.status !== 0) {
    throw new Error(`JHEP-235 local fixture failed: ${result.error?.message ?? result.status}`);
  }
  return result.stdout.trim();
}

function seed(): Fixture {
  return JSON.parse(python(["-m", "scripts.seed_exam_publication_e2e", "--confirm-local"])) as Fixture;
}

async function login(page: Page, account: Administrator): Promise<AuthHeaders> {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Two-factor verification" })).toBeVisible();
  const code = python(["-c", "import sys, pyotp; print(pyotp.TOTP(sys.stdin.read().strip()).now())"], account.totp_secret);
  await page.getByLabel("Authenticator code").fill(code);
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/questions\/?$/);
  const token = await page.evaluate(() => sessionStorage.getItem("jhep_auth_token"));
  if (!token) throw new Error("Authenticated administrator session missing");
  return { Authorization: `Bearer ${token}` };
}

async function activate(locator: Locator, touch: boolean) {
  if (touch) await locator.tap();
  else await locator.click();
}

async function noOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

function responseFor(page: Page, pathname: string, method: string) {
  return page.waitForResponse((response) => new URL(response.url()).pathname === pathname && response.request().method() === method, { timeout: 20_000 });
}

async function action(page: Page, pathname: string, method: string, button: Locator, touch: boolean) {
  const [response] = await Promise.all([responseFor(page, pathname, method), activate(button, touch)]);
  return response;
}

async function conflict(response: Response, token: string, method: string) {
  expect(response.status()).toBe(409);
  expect(await response.json()).toMatchObject({ detail: { code: conflictCode } });
  const request = response.request();
  if (method === "DELETE") {
    expect(await request.headerValue("x-exam-configuration-token")).toBe(token);
  } else {
    expect(request.postDataJSON()).toMatchObject({ expected_configuration_token: token });
  }
}

async function readExam(page: Page, auth: AuthHeaders, examId: string): Promise<ReviewedExam> {
  const response = await page.request.get(`${base}/${examId}`, { headers: auth });
  expect(response.status()).toBe(200);
  const exam = await response.json() as ReviewedExam;
  expect(exam.configuration_token).toMatch(/^[0-9a-f]{64}$/);
  return exam;
}

async function editExam(page: Page, auth: AuthHeaders, exam: ReviewedExam, count: number): Promise<ReviewedExam> {
  const response = await page.request.put(`${base}/${exam.id}`, {
    headers: auth,
    data: {
      name: exam.name, certification_id: exam.certification_id, category_id: exam.category_id,
      question_count: count, short_answer_count: 0, essay_count: 0,
      expected_configuration_token: exam.configuration_token,
    },
  });
  expect(response.status()).toBe(200);
  const saved = await response.json() as ReviewedExam;
  expect(saved.question_count).toBe(count);
  expect(saved.configuration_token).toMatch(/^[0-9a-f]{64}$/);
  expect(saved.configuration_token).not.toBe(exam.configuration_token);
  return saved;
}

async function publishExam(page: Page, auth: AuthHeaders, exam: ReviewedExam, published: boolean): Promise<ReviewedExam> {
  const response = await page.request.patch(`${base}/${exam.id}/publication`, {
    headers: auth,
    data: { is_published: published, expected_configuration_token: exam.configuration_token },
  });
  expect(response.status()).toBe(200);
  const saved = await response.json() as ReviewedExam;
  expect(saved.status).toBe(published ? "published" : "unpublished");
  expect(saved.configuration_token).toMatch(/^[0-9a-f]{64}$/);
  return saved;
}

async function openDetails(page: Page, exam: ReviewedExam, touch: boolean) {
  await page.goto("/admin/practice-exams");
  await activate(page.getByRole("button", { name: `Manage ${exam.name}`, exact: true }), touch);
  await expect(page.getByRole("heading", { name: exam.name, exact: true })).toBeVisible();
}

async function confirmDialog(page: Page, name: string, touch: boolean) {
  await activate(page.getByRole("button", { name: `${name} exam`, exact: true }), touch);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await noOverflow(page);
  return dialog.getByRole("button", { name: `Confirm ${name.toLowerCase()}`, exact: true });
}

for (const scenario of ["edit", "publish", "unpublish", "delete"] as const) {
  test(`JHEP-235 administrative exam concurrency: stale ${scenario} requires fresh review`, async ({ page, browser, baseURL, hasTouch }) => {
    test.setTimeout(180_000);
    // The existing seed command refuses non-local or production-looking databases.
    // Also avoid sending these test mutations through a remote frontend/proxy.
    for (const address of [baseURL, process.env.BACKEND_PROXY_TARGET]) {
      if (address && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(address).hostname)) {
        throw new Error("Administrative concurrency E2E requires a local frontend and backend");
      }
    }
    const first = seed();
    const second = seed();
    expect(first.administrator.email).not.toBe(second.administrator.email);
    const touch = hasTouch ?? false;
    const otherContext = await browser.newContext({ baseURL });
    try {
      const other = await otherContext.newPage();
      const firstAuth = await login(other, first.administrator);
      const secondAuth = await login(page, second.administrator);
      expect(firstAuth.Authorization === secondAuth.Authorization).toBe(false);
      const created = await other.request.post(base, {
        headers: firstAuth,
        data: {
          name: first.exam_name, certification_id: first.certification_id, category_id: first.category_id,
          question_count: 1, short_answer_count: 0, essay_count: 0,
        },
      });
      expect(created.status()).toBe(201);
      let initial = await created.json() as ReviewedExam;
      expect(initial.configuration_token).toMatch(/^[0-9a-f]{64}$/);
      if (scenario === "unpublish") initial = await publishExam(other, firstAuth, initial, true);
      const endpoint = `${base}/${initial.id}`;
      await openDetails(page, initial, touch);

      if (scenario === "edit") {
        await activate(page.getByRole("button", { name: "Edit exam", exact: true }), touch);
        const form = page.getByRole("form", { name: "Edit practice exam" });
        const name = form.getByLabel("Exam name", { exact: true });
        const count = form.getByLabel("Question count (1–100)", { exact: true });
        const localName = `${initial.name} local edit`;
        await name.fill(localName);
        const latest = await editExam(other, firstAuth, initial, 2);
        const save = form.getByRole("button", { name: "Save changes", exact: true });
        await conflict(await action(page, endpoint, "PUT", save, touch), initial.configuration_token, "PUT");
        const panel = form.getByRole("region", { name: "Configuration conflict" });
        await expect(panel.getByRole("alert")).toContainText("Your changes were not saved");
        await expect(name).toHaveValue(localName);
        await expect(count).toHaveValue("1");
        await expect(save).toBeDisabled();
        expect(await readExam(other, firstAuth, initial.id)).toEqual(latest);
        await noOverflow(page);
        await activate(panel.getByRole("button", { name: "Review latest configuration" }), touch);
        await expect(panel.getByText("Latest saved configuration", { exact: true })).toBeVisible();
        await expect(name).toHaveValue(localName);
        await expect(count).toHaveValue("1");
        await expect(save).toBeDisabled();
        await noOverflow(page);
        await activate(panel.getByRole("button", { name: "Replace draft with latest configuration" }), touch);
        await expect(count).toHaveValue("2");
        await expect(name).toHaveValue(latest.name);
        await name.fill(localName);
        const saved = await action(page, endpoint, "PUT", save, touch);
        expect(saved.status()).toBe(200);
        expect(saved.request().postDataJSON()).toMatchObject({ expected_configuration_token: latest.configuration_token, question_count: 2 });
        await expect(page.getByText(/Changes saved for/)).toBeVisible();
        expect(await readExam(other, firstAuth, initial.id)).toMatchObject({ name: localName, question_count: 2, status: "draft" });
        return;
      }

      const label = scenario === "publish" ? "Publish" : scenario === "unpublish" ? "Unpublish" : "Delete";
      const confirm = await confirmDialog(page, label, touch);
      // Change the persisted exam only after the other administrator has reviewed the dialog.
      let latest = initial;
      if (scenario === "unpublish") latest = await publishExam(other, firstAuth, latest, false);
      latest = await editExam(other, firstAuth, latest, 2);
      if (scenario === "unpublish") latest = await publishExam(other, firstAuth, latest, true);
      const method = scenario === "delete" ? "DELETE" : "PATCH";
      const actionPath = scenario === "delete" ? endpoint : `${endpoint}/publication`;
      await conflict(await action(page, actionPath, method, confirm, touch), initial.configuration_token, method);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const notice = page.getByRole("alert").filter({ hasText: "This exam has changed" });
      await expect(notice).toBeVisible();
      await expect(notice).toContainText(scenario === "delete" ? "Nothing was deleted" : "Publication was not changed");
      await expect(page.getByRole("button", { name: `${label} exam`, exact: true })).toBeDisabled();
      expect(await readExam(other, firstAuth, initial.id)).toEqual(latest);
      await noOverflow(page);

      if (scenario === "delete") {
        await activate(page.getByRole("region", { name: "Delete practice exam" }).getByRole("button", { name: "Refresh exams" }), touch);
        await activate(page.getByRole("button", { name: `Manage ${latest.name}`, exact: true }), touch);
      } else {
        await activate(page.getByRole("button", { name: "Recheck readiness", exact: true }), touch);
      }
      await expect(page.getByRole("button", { name: `${label} exam`, exact: true })).toBeEnabled();
      await expect(notice).toHaveCount(0);
      // Refresh must not perform the rejected operation automatically.
      expect(await readExam(other, firstAuth, initial.id)).toEqual(latest);
      const retry = await confirmDialog(page, label, touch);
      const accepted = await action(page, actionPath, method, retry, touch);
      if (scenario === "delete") {
        expect(accepted.status()).toBe(204);
        expect(await accepted.request().headerValue("x-exam-configuration-token")).toBe(latest.configuration_token);
        await expect(page.getByText(/was deleted successfully/)).toBeVisible();
        expect((await other.request.get(endpoint, { headers: firstAuth })).status()).toBe(404);
      } else {
        expect(accepted.status()).toBe(200);
        expect(accepted.request().postDataJSON()).toMatchObject({ expected_configuration_token: latest.configuration_token });
        const saved = await readExam(other, firstAuth, initial.id);
        expect(saved).toMatchObject({ question_count: 2, status: scenario === "publish" ? "published" : "unpublished" });
        await expect(page.getByRole("button", { name: scenario === "publish" ? "Unpublish exam" : "Publish exam", exact: true })).toBeVisible();
      }
      await noOverflow(page);
    } finally {
      await otherContext.close();
    }
  });
}
