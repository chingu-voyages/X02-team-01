import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { ExamCreatedResponse, ExamQuestion, ExamResultsResponse } from "../src/types/exam-api.types";
import type { ExamHistory, ExamHistoryAttempt } from "../src/types/exam-history.types";

type AuthHeaders = { Authorization: string };
type Fixture = {
  email: string;
  password: string;
  certification_id: string;
  category_id: string;
  practice_exam_id: string;
  question_count: number;
};
type MixedFixture = Fixture & {
  exam_name: string;
  versions: Record<"single_correct" | "single_wrong" | "single_unanswered" | "multi_correct" | "multi_partial" | "written", string>;
};
const historyApi = "/api/v1/exams/history";
const historyRoute = "**/api/v1/exams/history";
const privateAnswer = "JHEP-199 learner's original private written response.";

function localFixture<T>(module: string, ...args: string[]): T {
  const backend = path.resolve(process.cwd(), "../backend");
  const result = spawnSync(path.join(backend, ".venv/bin/python"), ["-m", module, "--confirm-local", ...args], {
    cwd: backend, env: process.env, encoding: "utf8", timeout: 60_000,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Unable to prepare local JHEP-199 fixture: ${result.error?.message ?? result.stderr}`);
  }
  return JSON.parse(result.stdout) as T;
}

function simpleFixture() {
  return localFixture<Fixture>("scripts.seed_navigation_e2e", "--mode", "immediate");
}

async function login(page: Page, fixture: Fixture): Promise<AuthHeaders> {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(fixture.email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/categories\/?$/);
  const token = await page.evaluate(() => sessionStorage.getItem("jhep_auth_token"));
  if (!token) throw new Error("Learner login did not establish a session");
  return { Authorization: `Bearer ${token}` };
}

async function logout(page: Page) {
  const button = page.getByRole("button", { name: "Log Out", exact: true });
  // Next.js development tooling can cover the bottom-left console action.
  // These session tests exercise the real accessible button using the keyboard,
  // without forcing a click, removing the overlay, or bypassing authentication.
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  await button.focus({ timeout: 20_000 });
  await expect(button).toBeFocused();
  await button.press("Enter", { timeout: 20_000 });
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("jhep_auth_token"))).toBeNull();
}

function attemptApi(id: string) { return `/api/v1/exams/${id}`; }
function resultsPath(id: string) { return `/exams/${id}/results`; }
function reviewPath(id: string) { return `/exams/${id}/review`; }

async function createAttempt(page: Page, fixture: Fixture, headers: AuthHeaders) {
  const response = await page.request.post("/api/v1/exams", {
    headers,
    data: {
      certification_id: fixture.certification_id,
      category_id: fixture.category_id,
      practice_exam_id: fixture.practice_exam_id,
      question_count: fixture.question_count,
    },
  });
  expect(response.status(), "create actual published attempt").toBe(201);
  const attempt = await response.json() as ExamCreatedResponse;
  expect(attempt.questions).toHaveLength(fixture.question_count);
  return attempt;
}

function optionIds(question: ExamQuestion, positions: number[]) {
  return positions.map((position) => {
    const option = question.options.find((item) => item.position === position);
    if (!option) throw new Error(`Fixture option ${position} not found`);
    return option.id;
  });
}

async function finish(
  page: Page,
  attempt: ExamCreatedResponse,
  headers: AuthHeaders,
  answer: (question: ExamQuestion) => { selected_option_ids: string[] } | { text_response: string },
) {
  for (const question of attempt.questions) {
    const response = await page.request.post(`${attemptApi(attempt.attempt_id)}/responses/${question.id}/submit`, {
      headers, data: answer(question),
    });
    expect(response.status(), `record answer ${question.position}`).toBe(200);
  }
  const response = await page.request.post(`${attemptApi(attempt.attempt_id)}/submit`, { headers });
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ attempt_id: attempt.attempt_id, status: "submitted" });
}

async function finishSimple(page: Page, fixture: Fixture, headers: AuthHeaders, correct: boolean) {
  const attempt = await createAttempt(page, fixture, headers);
  await finish(page, attempt, headers, (question) => ({ selected_option_ids: optionIds(question, [correct ? 1 : 2]) }));
  return attempt;
}

async function readHistory(page: Page, headers: AuthHeaders) {
  const response = await page.request.get(historyApi, { headers });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  const payload = await response.json() as ExamHistory;
  expect(Object.keys(payload)).toEqual(["attempts"]);
  for (const attempt of payload.attempts) {
    expect(Object.keys(attempt).sort()).toEqual([
      "attempt_id", "certification_name", "name", "passed", "practice_exam_id", "result_status", "score_percent", "submitted_at",
    ]);
  }
  return payload.attempts;
}

async function readResults(page: Page, id: string, headers: AuthHeaders) {
  const response = await page.request.get(`${attemptApi(id)}/results`, { headers });
  expect(response.status()).toBe(200);
  const payload = await response.json() as ExamResultsResponse;
  expect(payload.attempt_id).toBe(id);
  return payload;
}

const historyList = (page: Page) => page.getByRole("list", { name: "Completed practice exam attempts", exact: true });
const resultLinks = (page: Page) => historyList(page).getByRole("link", { name: /^View results for / });
const rowFor = (page: Page, id: string) => historyList(page).getByRole("listitem").filter({ has: page.locator(`a[href="${resultsPath(id)}"]`) });
const historyBack = (page: Page) => page.getByRole("link", { name: "Back to My History", exact: true });

async function expectHistoryOrder(page: Page, ids: string[]) {
  await expect(page.getByRole("heading", { name: "My History", exact: true })).toBeVisible();
  await expect(historyList(page).getByRole("listitem")).toHaveCount(ids.length);
  await expect(resultLinks(page)).toHaveCount(ids.length);
  for (const [index, id] of ids.entries()) {
    await expect(resultLinks(page).nth(index)).toHaveAttribute("href", resultsPath(id));
  }
}

async function openHistory(page: Page) {
  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "My History", exact: true })).toBeVisible();
}

async function expectNoOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

async function expectTouchTarget(locator: Locator) {
  await expect(locator).toBeVisible();
  const bounds = await locator.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.width).toBeGreaterThanOrEqual(44);
  expect(bounds!.height).toBeGreaterThanOrEqual(44);
}

const browserErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydration|hydrating|server.rendered HTML|Minified React error #(?:418|423|425)\b/i.test(message.text())) {
      errors.push(message.text());
    }
  });
});
test.afterEach(({ page }) => expect(browserErrors.get(page) ?? [], "uncaught browser and hydration errors").toEqual([]));

test.describe("JHEP-199 learner attempt history", () => {
  test("real retakes, unfinished exclusion, results/review round trip and session persistence", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const first = await finishSimple(page, fixture, headers, true);
    const retake = await finishSimple(page, fixture, headers, false);
    const unfinished = await createAttempt(page, fixture, headers);
    const before = await readHistory(page, headers);
    expect(before.map((item) => item.attempt_id)).toEqual([retake.attempt_id, first.attempt_id]);
    expect(before.map((item) => [item.score_percent, item.passed])).toEqual([[0, false], [100, true]]);
    expect(before.some((item) => item.attempt_id === unfinished.attempt_id)).toBe(false);
    const beforeResults = await Promise.all([readResults(page, first.attempt_id, headers), readResults(page, retake.attempt_id, headers)]);

    // Track browser exam mutations only AFTER setup; history is read-only.
    const writes: string[] = [];
    page.on("request", (request) => {
      if (/^\/api\/v1\/exams(?:\/|$)/.test(new URL(request.url()).pathname) && !["GET", "HEAD", "OPTIONS"].includes(request.method())) {
        writes.push(`${request.method()} ${request.url()}`);
      }
    });
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await nav.getByRole("link", { name: "My History", exact: true }).click();
    await expect(page).toHaveURL(/\/history\/?$/);
    await expect(nav.getByRole("link", { name: "My History", exact: true })).toHaveAttribute("aria-current", "page");
    await expectHistoryOrder(page, [retake.attempt_id, first.attempt_id]);
    await expect(rowFor(page, retake.attempt_id).getByText("Completed attempt 2", { exact: true })).toBeVisible();
    await expect(rowFor(page, retake.attempt_id).getByText("Not passed", { exact: true })).toBeVisible();
    await expect(rowFor(page, first.attempt_id).getByText("Passed", { exact: true })).toBeVisible();
    const oldest = resultLinks(page).nth(1);
    await oldest.focus();
    await expect(oldest).toBeFocused();
    await oldest.press("Enter");
    await expect(page).toHaveURL(new RegExp(`${resultsPath(first.attempt_id)}/?$`));
    await expect(page.getByRole("heading", { name: "Practice exam complete", exact: true })).toBeVisible();
    const review = page.getByRole("link", { name: "Review Answers", exact: true });
    await expect(review).toHaveAttribute("href", reviewPath(first.attempt_id));
    await review.click();
    await expect(page).toHaveURL(new RegExp(`${reviewPath(first.attempt_id)}/?$`));
    await expect(page.getByRole("list", { name: "Completed exam questions" }).getByRole("listitem")).toHaveCount(first.question_count);
    await page.getByRole("link", { name: "Back to Results", exact: true }).click();
    await historyBack(page).click();
    await expectHistoryOrder(page, [retake.attempt_id, first.attempt_id]);
    await resultLinks(page).first().click();
    await expect(page).toHaveURL(new RegExp(`${resultsPath(retake.attempt_id)}/?$`));
    await expect(page.getByRole("link", { name: "Review Answers", exact: true })).toHaveAttribute("href", reviewPath(retake.attempt_id));
    await historyBack(page).click();
    await expect(page).toHaveURL(/\/history\/?$/);
    await page.reload();
    await expectHistoryOrder(page, [retake.attempt_id, first.attempt_id]);
    await logout(page);
    const freshHeaders = await login(page, fixture);
    await openHistory(page);
    await expectHistoryOrder(page, [retake.attempt_id, first.attempt_id]);
    expect(await readHistory(page, freshHeaders)).toEqual(before);
    expect(await Promise.all([readResults(page, first.attempt_id, freshHeaders), readResults(page, retake.attempt_id, freshHeaders)])).toEqual(beforeResults);
    expect(writes).toEqual([]);
  });

  test("pending grading becomes final on the same historical entry after catalog and question edits", async ({ page }) => {
    const fixture = localFixture<MixedFixture>("scripts.seed_exam_history_e2e", "--mode", "deferred");
    const headers = await login(page, fixture);
    const attempt = await createAttempt(page, fixture, headers);
    const id = attempt.attempt_id;
    await finish(page, attempt, headers, (question) => {
      if (question.question_type === "short_answer") return { text_response: privateAnswer };
      const positions = question.id === fixture.versions.multi_correct ? [1, 3] : [1];
      return { selected_option_ids: optionIds(question, positions) };
    });
    const [pending] = await readHistory(page, headers);
    expect(pending).toMatchObject({ attempt_id: id, name: fixture.exam_name, result_status: "pending_manual_grading", score_percent: null, passed: null });
    const provisional = await readResults(page, id, headers);
    expect(provisional.grading_complete).toBe(false);
    expect(provisional.passed).toBeNull();
    await openHistory(page);
    await expectHistoryOrder(page, [id]);
    await expect(rowFor(page, id).getByText("Pending grading", { exact: true })).toBeVisible();
    await expect(rowFor(page, id).getByText(/Your final score will appear/)).toBeVisible();
    await expect(rowFor(page, id).getByText(/\d\s*%/)).toHaveCount(0);
    await expect(rowFor(page, id).getByText(privateAnswer, { exact: true })).toHaveCount(0);
    await resultLinks(page).first().click();
    await expect(page.getByRole("heading", { name: "Written responses awaiting review" })).toBeVisible();
    await historyBack(page).click();
    await expectHistoryOrder(page, [id]);

    const replacement = localFixture<{ replacement_id: string }>("scripts.seed_question_review_e2e", "--attempt-id", id, "--replace-version", fixture.versions.single_correct);
    localFixture<{ attempt_id: string }>("scripts.seed_exam_history_e2e", "--grade-attempt", id, "--written-version", fixture.versions.written);
    const finalized = await readHistory(page, headers);
    expect(finalized).toHaveLength(1);
    expect(finalized[0]).toMatchObject({ attempt_id: id, name: fixture.exam_name, certification_name: pending.certification_name, submitted_at: pending.submitted_at, result_status: "finalized", passed: true });
    expect(finalized[0].score_percent).toBeCloseTo(85.7143, 4);
    const result = await readResults(page, id, headers);
    expect(result).toMatchObject({ exam_name: fixture.exam_name, score_percent: finalized[0].score_percent, passed: true, grading_complete: true, passing_score_percent: 65 });
    await page.reload();
    await expectHistoryOrder(page, [id]);
    await expect(rowFor(page, id).getByText("Passed", { exact: true })).toBeVisible();
    await expect(rowFor(page, id).getByText("Pending grading", { exact: true })).toHaveCount(0);
    await expect(rowFor(page, id).getByText(/^Final score:\s*86%$/)).toBeVisible();
    await expect(rowFor(page, id).getByText(/85\.7143%/)).toHaveCount(0);
    await expect(rowFor(page, id).getByRole("heading", { name: fixture.exam_name, exact: true })).toBeVisible();
    await resultLinks(page).first().click();
    await expect(page.getByText(`${fixture.exam_name} · Practice Exam`, { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Review Answers", exact: true }).click();
    const original = attempt.questions.find((question) => question.id === fixture.versions.single_correct)!;
    const link = page.getByRole("list", { name: "Completed exam questions" }).locator(`a[href="${reviewPath(id)}/questions/${original.id}"]`);
    await link.click();
    await expect(page.getByRole("heading", { name: original.question_text, exact: true })).toBeVisible();
    const inaccessible = await page.request.get(`${attemptApi(id)}/review/questions/${replacement.replacement_id}`, { headers });
    expect(inaccessible.status()).toBe(404);
    await page.getByRole("link", { name: "Back to questions", exact: true }).click();
    await page.getByRole("link", { name: "Back to Results", exact: true }).click();
    await historyBack(page).click();
    await expectHistoryOrder(page, [id]);
  });

  test("real cross-account isolation, direct URL protection, and an empty history", async ({ page }) => {
    const owner = simpleFixture();
    const headers = await login(page, owner);
    const completed = await finishSimple(page, owner, headers, true);
    const id = completed.attempt_id;
    await openHistory(page);
    await expectHistoryOrder(page, [id]);
    const [entry] = await readHistory(page, headers);
    expect(entry.name).not.toBeNull();
    await logout(page);
    expect((await page.request.get(historyApi)).status()).toBe(401);
    await page.goto("/history");
    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    await expect(historyList(page)).toHaveCount(0);

    const other = simpleFixture();
    const otherHeaders = await login(page, other);
    expect(await readHistory(page, otherHeaders)).toEqual([]);
    await openHistory(page);
    await expect(page.getByRole("heading", { name: "No completed exams yet", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse practice exams", exact: true })).toHaveAttribute("href", "/categories");
    await expect(historyList(page)).toHaveCount(0);
    await expect(page.getByText(entry.name!, { exact: true }).filter({ visible: true })).toHaveCount(0);
    for (const suffix of ["/results", "/review", `/review/questions/${completed.questions[0].id}`]) {
      const foreign = await page.request.get(`${attemptApi(id)}${suffix}`, { headers: otherHeaders });
      const unknown = await page.request.get(`${attemptApi(randomUUID())}${suffix}`, { headers: otherHeaders });
      expect(foreign.status()).toBe(404);
      expect(unknown.status()).toBe(404);
      expect(await foreign.json()).toEqual(await unknown.json());
    }
    await page.goto(resultsPath(id));
    await expect(page.getByRole("alert").filter({ hasText: "Exam attempt not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Review Answers", exact: true })).toHaveCount(0);
    await historyBack(page).click();
    await expect(page.getByRole("heading", { name: "No completed exams yet" })).toBeVisible();
    await page.goto(reviewPath(id));
    await expect(page.getByRole("alert").filter({ hasText: "This exam review is unavailable." })).toBeVisible();
    await expect(page.getByRole("list", { name: "Completed exam questions" })).toHaveCount(0);
  });

  test("recoverable HTTP failure and malformed response never display misleading history", async ({ page }) => {
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const attempt = await finishSimple(page, fixture, headers, true);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    // Keep a phase stable across duplicate development-mode effects. Do not
    // consume a scripted response merely because React reissued a GET.
    let phase = 0;
    const seen = new Set<number>();
    await page.route(historyRoute, async (route) => {
      const requestPhase = phase;
      seen.add(requestPhase);
      if (requestPhase === 0) {
        await gate;
        await route.fulfill({ status: 503, json: { detail: "PRIVATE server detail" } });
      } else if (requestPhase === 1) {
        await route.fulfill({ status: 200, json: { attempts: [{ attempt_id: "not-a-uuid" }] } });
      } else await route.continue();
    });
    try {
      await openHistory(page);
      await expect(page.getByRole("status").filter({ hasText: "Loading exam history" })).toBeVisible();
    } finally { release(); }
    const retry = page.getByRole("button", { name: "Retry loading history", exact: true });
    const alert = page.getByRole("alert").filter({ hasText: "We couldn't load your exam history." });
    await expect(alert).toBeVisible();
    await expect(historyList(page)).toHaveCount(0);
    await expect(page.getByText("PRIVATE server detail", { exact: true })).toHaveCount(0);
    phase = 1;
    await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === historyApi && response.status() === 200),
      retry.click(),
    ]);
    await expect(alert).toBeVisible();
    await expect(historyList(page)).toHaveCount(0);
    phase = 2;
    await retry.click();
    await expectHistoryOrder(page, [attempt.attempt_id]);
    expect([...seen].sort()).toEqual([0, 1, 2]);
    await page.unroute(historyRoute);
  });

  test("large history and long names fit small mobile through desktop layouts", async ({ page }) => {
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const attempt = await finishSimple(page, fixture, headers, true);
    const [record] = await readHistory(page, headers);
    const attempts: ExamHistoryAttempt[] = Array.from({ length: 40 }, (_, index) => ({
      ...record,
      attempt_id: index === 0 ? attempt.attempt_id : randomUUID(),
      name: "LongExamName".repeat(18),
      submitted_at: new Date(Date.now() - index * 60_000).toISOString(),
    }));
    // Stress only the frontend list, not the DB with 40 artificial results.
    await page.route(historyRoute, (route) => route.fulfill({ status: 200, json: { attempts } }));
    await openHistory(page);
    await expectHistoryOrder(page, attempts.map((item) => item.attempt_id));
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await expectNoOverflow(page);
      await expectTouchTarget(resultLinks(page).first());
      await resultLinks(page).last().scrollIntoViewIfNeeded();
      await expectTouchTarget(resultLinks(page).last());
      await expectNoOverflow(page);
    }
    await page.unroute(historyRoute);
  });
});

test.describe("JHEP-199 mobile touch journey", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("opens and closes mobile navigation and revisits the exact result by touch", async ({ page }) => {
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const attempt = await finishSimple(page, fixture, headers, true);
    const trigger = page.getByRole("button", { name: "Open navigation menu", exact: true });
    await expectTouchTarget(trigger);
    await trigger.tap();
    const drawer = page.getByRole("complementary", { name: "Mobile navigation", exact: true });
    const close = drawer.getByRole("button", { name: "Close menu", exact: true });
    await expectTouchTarget(close);
    await close.tap();
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.tap();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.tap();
    const history = drawer.getByRole("link", { name: "My History", exact: true });
    await expectTouchTarget(history);
    await history.tap();
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(/\/history\/?$/);
    await expectHistoryOrder(page, [attempt.attempt_id]);
    await expectNoOverflow(page);
    await expectTouchTarget(resultLinks(page).first());
    await resultLinks(page).first().tap();
    await expect(page).toHaveURL(new RegExp(`${resultsPath(attempt.attempt_id)}/?$`));
    await expectTouchTarget(historyBack(page));
    await historyBack(page).tap();
    await expectHistoryOrder(page, [attempt.attempt_id]);
    await expectNoOverflow(page);
    await page.setViewportSize({ width: 812, height: 375 });
    await expectNoOverflow(page);
    await expectTouchTarget(resultLinks(page).first());
  });
});
