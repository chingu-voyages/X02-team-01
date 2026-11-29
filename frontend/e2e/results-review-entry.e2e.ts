import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type {
  ExamCreatedResponse,
  ExamQuestion,
  ExamResultsResponse,
} from "../src/types/exam-api.types";
import type { CompletedExamReview } from "../src/types/exam-review.types";

type Fixture = {
  email: string;
  password: string;
  certification_id: string;
  category_id: string;
  practice_exam_id: string;
  question_count: number;
};
type AuthHeaders = { Authorization: string };

const description =
  "Read-only review. Reviewing will not change your saved answers or score.";

// Use the existing isolated, local-only seeders. Never depend on a shared
// demo learner's history or replace any of its credentials.
function seed(mode: "immediate" | "mixed" = "immediate"): Fixture {
  const backend = path.resolve(process.cwd(), "../backend");
  const args = mode === "mixed"
    ? ["-m", "scripts.seed_completed_review_e2e", "--confirm-local"]
    : ["-m", "scripts.seed_navigation_e2e", "--confirm-local", "--mode", mode];
  const result = spawnSync(path.join(backend, ".venv/bin/python"), args, {
    cwd: backend,
    env: process.env,
    encoding: "utf8",
    timeout: 60_000,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Unable to seed JHEP-73 ${mode} fixture. ${result.error?.message ?? result.stderr}`);
  }
  return JSON.parse(result.stdout) as Fixture;
}

async function login(page: Page, fixture: Fixture): Promise<AuthHeaders> {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(fixture.email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/categories\/?$/);
  const token = await page.evaluate(() => sessionStorage.getItem("jhep_auth_token"));
  if (!token) throw new Error("Login did not establish a learner session");
  return { Authorization: `Bearer ${token}` };
}

function paths(id: string) {
  const page = `/exams/${id}`;
  const api = `/api/v1${page}`;
  return { results: `${page}/results`, review: `${page}/review`, api,
    resultsApi: `${api}/results`, reviewApi: `${api}/review` };
}

function ordered(attempt: ExamCreatedResponse) {
  return [...attempt.questions].sort((a, b) => a.position - b.position);
}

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
  expect(response.status(), "start a real published exam").toBe(201);
  const attempt = (await response.json()) as ExamCreatedResponse;
  expect(attempt.questions).toHaveLength(fixture.question_count);
  return attempt;
}

async function submitAnswer(
  page: Page,
  id: string,
  question: ExamQuestion,
  headers: AuthHeaders,
  data: { selected_option_ids: string[] } | { text_response: string },
) {
  const response = await page.request.post(
    `${paths(id).api}/responses/${question.id}/submit`,
    { headers, data },
  );
  expect(response.ok(), `submit fixture question ${question.position}`).toBe(true);
}

async function answerChoices(
  page: Page,
  attempt: ExamCreatedResponse,
  headers: AuthHeaders,
  position: 1 | 2,
) {
  for (const question of ordered(attempt).filter((item) => item.question_type === "multiple_choice")) {
    const option = question.options.find((item) => item.position === position);
    if (!option) throw new Error(`Missing fixture option ${position}`);
    await submitAnswer(page, attempt.attempt_id, question, headers, { selected_option_ids: [option.id] });
  }
}

async function finish(page: Page, id: string, headers: AuthHeaders) {
  const response = await page.request.post(`${paths(id).api}/submit`, { headers });
  expect(response.ok(), "final submission").toBe(true);
  expect(await response.json()).toMatchObject({ attempt_id: id, status: "submitted" });
}

async function snapshot(page: Page, id: string, headers: AuthHeaders) {
  const [attempt, results] = await Promise.all([
    page.request.get(paths(id).api, { headers }),
    page.request.get(paths(id).resultsApi, { headers }),
  ]);
  expect(attempt.status()).toBe(200);
  expect(results.status()).toBe(200);
  return { attempt: await attempt.json(), results: (await results.json()) as ExamResultsResponse };
}

async function readReview(page: Page, attempt: ExamCreatedResponse, headers: AuthHeaders) {
  const response = await page.request.get(paths(attempt.attempt_id).reviewApi, { headers });
  expect(response.status()).toBe(200);
  const review = (await response.json()) as CompletedExamReview;
  expect(review.attempt_id).toBe(attempt.attempt_id);
  expect(review.questions.map((item) => item.question_version_id)).toEqual(ordered(attempt).map((item) => item.id));
  expect(review.questions.map((item) => item.position)).toEqual(ordered(attempt).map((item) => item.position));
  return review;
}

function trackExamWrites(page: Page) {
  const writes: string[] = [];
  page.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (/^\/api\/v1\/exams(?:\/|$)/.test(pathname) && !["GET", "HEAD", "OPTIONS"].includes(request.method())) {
      writes.push(`${request.method()} ${pathname}`);
    }
  });
  return writes;
}

function entry(page: Page) {
  return page.getByRole("link", { name: "Review Answers", exact: true });
}

function secondary(page: Page) {
  return page.getByRole("link", { name: "Back to practice exams", exact: true });
}

function back(page: Page) {
  return page.getByRole("link", { name: "Back to Results", exact: true });
}

function list(page: Page) {
  return page.getByRole("list", { name: "Completed exam questions", exact: true });
}

async function expectAlert(page: Page, message: string) {
  // Next.js includes its own route-announcer alert. Scope by the actual error.
  const alert = page.getByRole("alert").filter({ hasText: message });
  await expect(alert).toHaveText(message);
  await expect(alert).toBeVisible();
}

async function expectNoEntry(page: Page) {
  await expect(entry(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review Answers", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Practice exam complete", exact: true })).toHaveCount(0);
}

async function expectEntry(page: Page, id: string) {
  await expect(entry(page)).toHaveCount(1);
  await expect(entry(page)).toBeVisible();
  await expect(entry(page)).toHaveAttribute("href", paths(id).review);
  await expect(entry(page)).toHaveAccessibleDescription(description);
  await expect(page.getByRole("region", { name: /^next step$/i }).getByText(description, { exact: true })).toBeVisible();
  await expect(secondary(page)).toHaveAttribute("href", "/categories");
}

async function expectReview(page: Page, id: string, review: CompletedExamReview) {
  await expect(page).toHaveURL(new RegExp(`${paths(id).review}/?$`));
  await expect(page.getByRole("heading", { name: "Review answers", exact: true, level: 1 })).toBeVisible();
  await expect(back(page)).toHaveAttribute("href", paths(id).results);
  await expect(list(page).getByRole("listitem")).toHaveCount(review.questions.length);
  await expect(list(page).getByRole("heading", { level: 3 })).toHaveText(review.questions.map((item) => `Question ${item.position}`));
  const links = list(page).getByRole("link");
  for (const [index, question] of review.questions.entries()) {
    await expect(links.nth(index)).toHaveAttribute("href", `${paths(id).review}/questions/${question.question_version_id}`);
  }
}

async function expectNoOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

async function expectUsableActions(page: Page, width: number) {
  await expectNoOverflow(page);
  // Measure rendered targets, not Tailwind class names or a screenshot.
  const primary = await entry(page).boundingBox();
  const alternative = await secondary(page).boundingBox();
  if (!primary || !alternative) throw new Error("Results actions have no rendered boxes");
  for (const box of [primary, alternative]) {
    expect(box.height, `touch height at ${width}px`).toBeGreaterThanOrEqual(44);
    expect(box.width, `touch width at ${width}px`).toBeGreaterThanOrEqual(44);
    expect(box.x, `left edge at ${width}px`).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width, `right edge at ${width}px`).toBeLessThanOrEqual(width + 1);
  }
  const overlaps = primary.x < alternative.x + alternative.width &&
    alternative.x < primary.x + primary.width &&
    primary.y < alternative.y + alternative.height &&
    alternative.y < primary.y + primary.height;
  expect(overlaps, `separate action targets at ${width}px`).toBe(false);
  if (width <= 375) {
    expect(alternative.y).toBeGreaterThanOrEqual(primary.y + primary.height);
    expect(Math.abs(primary.x - alternative.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(primary.width - alternative.width)).toBeLessThanOrEqual(1);
  }
  const primaryFill = await entry(page).evaluate((element) => getComputedStyle(element).backgroundColor);
  const secondaryFill = await secondary(page).evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(primaryFill, "primary and secondary actions are visually distinct").not.toBe(secondaryFill);
}

function expectScore(page: Page, score: number) {
  // The score cards have separate desktop/mobile markup; only one is visible.
  return expect(page.getByText(new RegExp(`\\b${score}% scored`)).filter({ visible: true })).toBeVisible();
}

test.describe("JHEP-73 results review entry", () => {
  const errors = new WeakMap<Page, string[]>();
  test.beforeEach(({ page }) => {
    test.setTimeout(180_000);
    const messages: string[] = [];
    errors.set(page, messages);
    page.on("pageerror", (error) => messages.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /hydration|hydrating|server.rendered HTML|Minified React error #(?:418|423|425)\b/i.test(message.text())) {
        messages.push(message.text());
      }
    });
  });
  test.afterEach(({ page }) => {
    expect(errors.get(page) ?? [], "uncaught browser or hydration errors").toEqual([]);
  });

  test("responsive results CTA, keyboard activation, uppercase revisit and same-owner attempt isolation", async ({ page }) => {
    const fixture = seed();
    const headers = await login(page, fixture);
    const first = await createAttempt(page, fixture, headers);
    await answerChoices(page, first, headers, 1);
    await finish(page, first.attempt_id, headers);
    const second = await createAttempt(page, fixture, headers);
    await answerChoices(page, second, headers, 2);
    await finish(page, second.attempt_id, headers);
    const firstId = first.attempt_id;
    const secondId = second.attempt_id;
    expect(firstId).not.toBe(secondId);
    const beforeFirst = await snapshot(page, firstId, headers);
    const beforeSecond = await snapshot(page, secondId, headers);
    expect(beforeFirst.results.score_percent).toBe(100);
    expect(beforeSecond.results.score_percent).toBe(0);
    const firstReview = await readReview(page, first, headers);
    const secondReview = await readReview(page, second, headers);
    expect(firstReview.questions.every((item) => item.status === "correct")).toBe(true);
    expect(secondReview.questions.every((item) => item.status === "incorrect")).toBe(true);
    const writes = trackExamWrites(page);

    await page.goto(paths(firstId).results);
    await expectEntry(page, firstId);
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expectEntry(page, firstId);
      await expectScore(page, 100);
      await expectUsableActions(page, width);
    }
    // Tab backwards from the adjacent secondary action: no direct focus on
    // the CTA under test. Check the actual browser keyboard focus indicator.
    await secondary(page).focus();
    await page.keyboard.press("Shift+Tab");
    await expect(entry(page)).toBeFocused();
    await expect.poll(() => entry(page).evaluate((element) => {
      const style = getComputedStyle(element);
      return element.matches(":focus-visible") && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    })).toBe(true);
    await page.keyboard.press("Enter");
    await expectReview(page, firstId, firstReview);
    await expect(list(page).getByText("Correct", { exact: true })).toHaveCount(firstReview.questions.length);
    await back(page).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`${paths(firstId).results}/?$`));
    await expectEntry(page, firstId);
    await expectScore(page, 100);
    await page.reload();
    await expectEntry(page, firstId);

    // UUID spelling is not a distinct attempt. The real backend canonicalizes
    // the response ID, so a valid uppercase results URL must still work.
    await page.goto(paths(firstId.toUpperCase()).results);
    await expectEntry(page, firstId);
    await expectScore(page, 100);
    await entry(page).click();
    await expectReview(page, firstId, firstReview);
    await back(page).click();
    await expectEntry(page, firstId);

    await page.goto(paths(secondId).results);
    await expectEntry(page, secondId);
    await expectScore(page, 0);
    await page.reload();
    await expectEntry(page, secondId);
    await entry(page).click();
    await expectReview(page, secondId, secondReview);
    await expect(list(page).getByText("Incorrect", { exact: true })).toHaveCount(secondReview.questions.length);
    await back(page).click();
    await expectEntry(page, secondId);
    await expectScore(page, 0);
    expect(await snapshot(page, firstId, headers)).toEqual(beforeFirst);
    expect(await snapshot(page, secondId, headers)).toEqual(beforeSecond);
    expect(writes).toEqual([]);
  });

  test("no entry for unfinished, anonymous, foreign, missing or malformed results", async ({ page, browser }) => {
    const fixture = seed();
    const headers = await login(page, fixture);
    const attempt = await createAttempt(page, fixture, headers);
    const id = attempt.attempt_id;
    const unfinished = await page.request.get(paths(id).resultsApi, { headers });
    expect(unfinished.status()).toBe(409);
    await page.goto(paths(id).results);
    await expectAlert(page, "Attempt has not been submitted");
    await expectNoEntry(page);
    await finish(page, id, headers);
    await page.reload();
    await expectEntry(page, id);
    const before = await snapshot(page, id, headers);

    const stranger = seed();
    const otherContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
    try {
      const other = await otherContext.newPage();
      await other.goto(paths(id).results);
      await expect(other).toHaveURL(/\/login(?:\?|$)/);
      await expectNoEntry(other);
      const otherHeaders = await login(other, stranger);
      const unknownId = randomUUID();
      const foreign = await other.request.get(paths(id).resultsApi, { headers: otherHeaders });
      const unknown = await other.request.get(paths(unknownId).resultsApi, { headers: otherHeaders });
      expect(foreign.status()).toBe(404);
      expect(unknown.status()).toBe(404);
      expect(await foreign.json()).toEqual(await unknown.json());
      for (const deniedId of [id, unknownId]) {
        await other.goto(paths(deniedId).results);
        await expectAlert(other, "Exam attempt not found");
        await expectNoEntry(other);
        await expect(other.getByRole("heading", { name: "Question breakdown", exact: true })).toHaveCount(0);
      }
      await other.goto(paths("not-a-uuid").results);
      await expectAlert(other, "Invalid exam attempt ID.");
      await expectNoEntry(other);
    } finally {
      await otherContext.close();
    }
    await page.reload();
    await expectEntry(page, id);
    expect(await snapshot(page, id, headers)).toEqual(before);
  });

  test.describe("touch-enabled mobile", () => {
    test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

    test("recover from results and review failures without losing pending-grade results", async ({ page }) => {
      const fixture = seed("mixed");
      const headers = await login(page, fixture);
      const attempt = await createAttempt(page, fixture, headers);
      const id = attempt.attempt_id;
      const written = ordered(attempt).find((question) => question.question_type === "short_answer");
      if (!written) throw new Error("Mixed fixture has no written question");
      await submitAnswer(page, id, written, headers, { text_response: "JHEP-73 mobile saved answer" });
      await answerChoices(page, attempt, headers, 1);
      await finish(page, id, headers);
      const before = await snapshot(page, id, headers);
      expect(before.results).toMatchObject({ grading_complete: false, passed: null, pending_manual_grading_count: 1 });
      const review = await readReview(page, attempt, headers);
      const writes = trackExamWrites(page);

      // Only the browser's GETs are intercepted. The snapshots and other
      // fixture requests still use the actual authenticated backend.
      let failResults = true;
      let failReview = true;
      await page.route(`**${paths(id).resultsApi}`, async (route) => {
        if (failResults && route.request().method() === "GET") {
          await route.fulfill({ status: 503, json: { detail: "Results temporarily unavailable" } });
        } else {
          await route.continue();
        }
      });
      await page.route(`**${paths(id).reviewApi}`, async (route) => {
        if (failReview && route.request().method() === "GET") {
          await route.fulfill({ status: 503, json: { detail: "Review temporarily unavailable" } });
        } else {
          await route.continue();
        }
      });
      await page.goto(paths(id).results);
      await expectAlert(page, "Results temporarily unavailable");
      await expectNoEntry(page);
      failResults = false;
      await page.getByRole("button", { name: "Retry loading results", exact: true }).tap();
      await expect(page.getByRole("heading", { name: "Written responses awaiting review", exact: true })).toBeVisible();
      await expectEntry(page, id);
      await expectUsableActions(page, 375);
      await entry(page).tap();
      await expect(page).toHaveURL(new RegExp(`${paths(id).review}/?$`));
      await expectAlert(page, "Unable to load exam review. Please try again.");
      await expect(list(page)).toHaveCount(0);
      await expect(back(page)).toHaveAttribute("href", paths(id).results);
      await expect(back(page)).toBeVisible();
      await expectNoOverflow(page);
      // The learner can leave the failed review rather than being forced to retry.
      await back(page).tap();
      await expect(page).toHaveURL(new RegExp(`${paths(id).results}/?$`));
      await expectEntry(page, id);
      await expect(page.getByRole("heading", { name: "Written responses awaiting review", exact: true })).toBeVisible();
      failReview = false;
      await entry(page).tap();
      await expectReview(page, id, review);
      await expect(list(page).getByText("Pending Grading", { exact: true })).toHaveCount(1);
      await expectNoOverflow(page);
      await page.reload();
      await expectReview(page, id, review);
      await back(page).tap();
      await expectEntry(page, id);
      expect(await snapshot(page, id, headers)).toEqual(before);
      expect(writes).toEqual([]);
    });
  });
});
