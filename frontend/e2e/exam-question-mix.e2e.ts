import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { mobileNavigation } from "./helpers/exam-navigation";
import type { AdminPracticeExam } from "../src/features/admin/exam-management/types/admin-practice-exam-api.types";
import type { ExamAttempt, ExamCreatedResponse, ExamResultsResponse } from "../src/types/exam-api.types";

type Credentials = { email: string; password: string };
type Fixture = {
  administrator: Credentials & { totp_secret: string };
  learner: Credentials;
  certification_id: string;
  category_id: string;
  exam_name: string;
};
const backend = path.resolve(process.cwd(), "../backend");
function python(args: string[], input?: string) {
  const executable = path.join(backend, process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python");
  const result = spawnSync(executable, args, { cwd: backend, env: process.env, encoding: "utf8", timeout: 60_000, input });
  if (result.error || result.status !== 0) throw new Error(`JHEP-225 fixture: ${result.error?.message ?? result.stderr}`);
  return result.stdout.trim();
}
async function login(page: Page, account: Credentials) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
async function headers(page: Page) {
  const token = await page.evaluate(() => sessionStorage.getItem("jhep_auth_token"));
  if (!token) throw new Error("Authenticated test session missing");
  return { Authorization: `Bearer ${token}` };
}
function responseFor(page: Page, pathname: string, method: string) {
  return page.waitForResponse((response) => new URL(response.url()).pathname === pathname && response.request().method() === method);
}
async function noOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
async function jump(page: Page, number: number, mobile: boolean) {
  if (mobile) {
    const navigation = mobileNavigation(page);
    if (await navigation.trigger.getAttribute("aria-expanded") !== "true") await navigation.open();
    await navigation.navigator.getByRole("button", { name: `Question ${number}`, exact: true }).click();
    // Selecting a number normally closes the disclosure. Do not toggle a
    // closed disclosure open again while trying to close it.
    if (await navigation.trigger.getAttribute("aria-expanded") === "true") await navigation.close();
  } else {
    await page.getByRole("navigation", { name: "Question navigation", exact: true })
      .getByRole("button", { name: `Question ${number}`, exact: true }).click();
  }
}

for (const scenario of [
  { name: "desktop multiple-choice-only final results", width: 1440, short: 0, essay: 0, total: 2 },
  { name: "mobile exact mixed exam, autosave and pending review", width: 375, short: 1, essay: 1, total: 4 },
]) {
  test(`JHEP-225 ${scenario.name}`, async ({ page, browser }) => {
    test.setTimeout(240_000);
    const fixture = JSON.parse(python(["-m", "scripts.seed_exam_question_mix_e2e", "--confirm-local"])) as Fixture;
    await page.setViewportSize({ width: scenario.width, height: 900 });
    await login(page, fixture.administrator);
    await expect(page.getByRole("heading", { name: "Two-factor verification" })).toBeVisible();
    const code = python(["-c", "import sys, pyotp; print(pyotp.TOTP(sys.stdin.read().strip()).now())"], fixture.administrator.totp_secret);
    await page.getByLabel("Authenticator code").fill(code);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/questions\/?$/);
    await page.goto("/admin/practice-exams");
    await page.getByRole("button", { name: "New exam", exact: true }).click();
    const form = page.locator("#create-practice-exam");
    await form.getByLabel("Exam name", { exact: true }).fill(fixture.exam_name);
    await form.getByLabel("Certification", { exact: true }).selectOption(fixture.certification_id);
    await form.getByLabel("Category", { exact: true }).selectOption(fixture.category_id);
    await form.getByLabel("Question count (1–100)", { exact: true }).fill(String(scenario.total));
    await form.getByLabel("Short answers", { exact: true }).fill(String(scenario.short));
    await form.getByLabel("Essay questions", { exact: true }).fill(String(scenario.essay));
    await expect(form.getByRole("status")).toContainText(`${scenario.total - scenario.short - scenario.essay} multiple choice`);
    await noOverflow(page);
    const [createdResponse] = await Promise.all([
      responseFor(page, "/api/v1/admin/practice-exams", "POST"),
      form.getByRole("button", { name: "Create draft", exact: true }).click(),
    ]);
    expect(createdResponse.status()).toBe(201);
    const exam = await createdResponse.json() as AdminPracticeExam;
    expect(exam).toMatchObject({ short_answer_count: scenario.short, essay_count: scenario.essay });
    await page.getByRole("button", { name: "Publish exam", exact: true }).click();
    const [published] = await Promise.all([
      responseFor(page, `/api/v1/admin/practice-exams/${exam.id}/publication`, "PATCH"),
      page.getByRole("dialog").getByRole("button", { name: "Confirm publish", exact: true }).click(),
    ]);
    expect(published.status()).toBe(200);

    const context = await browser.newContext({ baseURL: "http://localhost:3030", viewport: { width: scenario.width, height: 900 } });
    try {
      const learner = await context.newPage();
      await login(learner, fixture.learner);
      await expect(learner).toHaveURL(/\/categories\/?$/);
      const [started] = await Promise.all([
        responseFor(learner, "/api/v1/exams", "POST"),
        learner.getByRole("button", { name: `Start exam — ${fixture.exam_name}`, exact: true }).click(),
      ]);
      expect(started.status()).toBe(201);
      const attempt = await started.json() as ExamCreatedResponse;
      expect(attempt.questions.filter((q) => q.question_type === "short_answer")).toHaveLength(scenario.short);
      expect(attempt.questions.filter((q) => q.question_type === "essay")).toHaveLength(scenario.essay);
      expect(new Set(attempt.questions.map((q) => q.id)).size).toBe(scenario.total);
      await expect(learner.getByRole("group", { name: "Exam save controls" })).toBeVisible();
      await expect(learner.getByText("Your drafts and question position save automatically.", { exact: true })).toHaveCount(0);
      const auth = await headers(learner);
      for (const [index, question] of attempt.questions.entries()) {
        await jump(learner, index + 1, scenario.width < 1280);
        await expect(learner.locator("#question-heading:visible")).toHaveText(question.question_text);
        if (question.question_type === "multiple_choice") {
          await learner.getByRole("radio", { name: /Option A/ }).check();
        } else {
          await learner.getByRole("textbox").fill("An isolated JHEP-225 written response for manual review.");
        }
        await expect(learner.getByRole("group", { name: "Exam save controls" }).getByRole("status")).toHaveText("Progress saved");
        if (index === 0) {
          // Refresh without using Save and leave; the same draft and position
          // must be restored through the existing server persistence flow.
          await learner.reload();
          await expect(learner.locator("#question-heading:visible")).toHaveText(question.question_text);
          if (question.question_type === "multiple_choice") {
            await expect(learner.getByRole("radio", { name: /Option A/ })).toBeChecked();
          } else {
            await expect(learner.getByRole("textbox")).toHaveValue("An isolated JHEP-225 written response for manual review.");
          }
          const restored = await learner.request.get(`/api/v1/exams/${attempt.attempt_id}`, { headers: auth });
          const data = await restored.json() as ExamAttempt;
          expect(data.attempt_id).toBe(attempt.attempt_id);
          expect(data.current_position).toBe(1);
        }
        const [submitted] = await Promise.all([
          responseFor(learner, `/api/v1/exams/${attempt.attempt_id}/responses/${question.id}/submit`, "POST"),
          learner.getByRole("button", { name: "Submit answer", exact: true }).click(),
        ]);
        expect(submitted.ok()).toBe(true);
      }
      await noOverflow(learner);
      // Essay-containing exams expose Finish in the main answer controls;
      // other mobile exams expose it in the navigation disclosure.
      const finish = learner.getByRole("button", { name: "Finish Exam", exact: true });
      if (scenario.width < 1280 && scenario.essay === 0) await mobileNavigation(learner).open();
      await expect(finish).toBeEnabled();
      const [finished] = await Promise.all([
        responseFor(learner, `/api/v1/exams/${attempt.attempt_id}/submit`, "POST"), finish.click(),
      ]);
      expect(finished.ok()).toBe(true);
      await expect(learner).toHaveURL(new RegExp(`/exams/${attempt.attempt_id}/results/?$`));
      const resultsResponse = await learner.request.get(`/api/v1/exams/${attempt.attempt_id}/results`, { headers: auth });
      expect(resultsResponse.ok()).toBe(true);
      const results = await resultsResponse.json() as ExamResultsResponse;
      expect(results.grading_complete).toBe(scenario.short + scenario.essay === 0);
      if (scenario.short + scenario.essay > 0) expect(results.passed).toBeNull();
      else expect(typeof results.passed).toBe("boolean");
      await noOverflow(learner);
    } finally {
      await context.close();
    }
  });
}
