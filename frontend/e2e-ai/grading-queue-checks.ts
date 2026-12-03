import { expect, type Browser, type Page } from "@playwright/test";
import { loginMfaAdministrator } from "../e2e/helpers/admin-mfa";
import { expectNoHorizontalOverflow } from "../e2e/helpers/essay-fixtures";
import type { ManualGradeQueueResponse } from "../src/types/exam-api.types";

type QueueTarget = {
  attemptId: string;
  versionId: string;
  examName: string;
};

const queuePath = "/api/v1/admin/grading/pending";
const uiPath = "/admin/manual-grading";

async function readQueue(page: Page, token: string, target: QueueTarget) {
  const response = await page.request.get(new URL(queuePath, page.url()).href, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  const data = (await response.json()) as ManualGradeQueueResponse;
  expect(data.count).toBe(data.items.length);
  const item = data.items.find(
    (entry) => entry.attempt_id === target.attemptId &&
      entry.question_version_id === target.versionId,
  );
  expect(item).toBeDefined();
  expect(item).toMatchObject({
    exam_name: target.examName,
    response_type: "short_answer",
    ai_feedback_state: "ready",
    max_points: 2,
  });
  return item!;
}

function reviewCard(page: Page, target: QueueTarget) {
  return page.getByRole("article").filter({
    has: page.locator(`a[href="${uiPath}/${target.attemptId}/${target.versionId}"]`),
  });
}

async function openQueue(page: Page, origin: string, target: QueueTarget) {
  await page.goto(new URL(uiPath, origin).href);
  await expect(page.getByRole("region", { name: "Grading queue summary" })).toBeVisible();
  await expect(reviewCard(page, target)).toBeVisible();
  await expect(reviewCard(page, target).getByText("AI feedback ready", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
}

export async function checkContributorQueue(
  page: Page, origin: string, token: string, target: QueueTarget,
) {
  const item = await readQueue(page, token, target);
  expect(item.ai_suggested_score ?? null).toBeNull();
  await openQueue(page, origin, target);
  await expect(page.getByText("AI suggested score · Provisional", { exact: true })).toHaveCount(0);
}

export async function checkAdministratorQueue(
  browser: Browser, learner: Page, learnerToken: string, target: QueueTarget,
) {
  // The existing AI fixture command has already verified the actual local QA DB.
  // Never let custom administrator credentials override the disposable fixture.
  if (["E2E_ADMIN_EMAIL", "E2E_ADMIN_PASSWORD", "E2E_ADMIN_TOTP_SECRET"].some(
    (name) => Boolean(process.env[name]),
  )) throw new Error("Unset custom E2E administrator credentials for queue QA.");
  const denied = await learner.request.get(queuePath, {
    headers: { Authorization: `Bearer ${learnerToken}` },
  });
  expect(denied.status()).toBe(403);

  const context = await browser.newContext({ viewport: learner.viewportSize() ?? undefined });
  try {
    const page = await context.newPage();
    const runtimeErrors: string[] = [];
    page.on("pageerror", (error) => runtimeErrors.push(error.message));
    const { access_token: token } = await loginMfaAdministrator(learner.request);
    const item = await readQueue(learner, token, target);
    expect(item.ai_suggested_score).toBe(1);
    await page.goto(new URL("/login", learner.url()).href);
    await page.evaluate((value) => sessionStorage.setItem("jhep_auth_token", value), token);
    await openQueue(page, learner.url(), target);

    const card = reviewCard(page, target);
    await expect(card.getByText("AI suggested score · Provisional", { exact: true })).toBeVisible();
    await expect(card.getByText("1 / 2", { exact: true })).toBeVisible();
    await expect(card.getByText("Not an official grade", { exact: true })).toBeVisible();

    const search = page.getByRole("searchbox", { name: "Search responses" });
    const exam = page.getByRole("combobox", { name: "Exam", exact: true });
    const feedback = page.getByRole("combobox", { name: "AI feedback status", exact: true });
    const sort = page.getByRole("combobox", { name: "Sort by", exact: true });
    let queueRequests = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === queuePath) queueRequests += 1;
    });

    // The exam name contains a per-fixture identifier, so earlier tests cannot
    // accidentally satisfy these assertions.
    await search.fill(target.examName);
    await expect(card).toBeVisible();
    await expect(exam).toBeVisible();
    await expect(feedback).toBeVisible();
    await expect(sort).toBeVisible();
    await search.focus();
    await expect(search).toBeFocused();
    await search.press("Tab");
    await expect(exam).toBeFocused();
    const examOption = exam.getByRole("option").filter({ hasText: target.examName });
    await expect(examOption).toHaveCount(1);
    const examValue = await examOption.getAttribute("value");
    expect(examValue).toBeTruthy();
    await exam.selectOption(examValue!);
    await feedback.selectOption("ready");
    await sort.selectOption("oldest");
    await expect(page.getByText(/^Showing 1 of \d+ responses$/)).toBeVisible();
    await expect(page.getByRole("article").filter({ has: page.getByRole("link", { name: "Review response", exact: true }) })).toHaveCount(1);
    await expect(card).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await feedback.selectOption("manual");
    await expect(card).toHaveCount(0);
    await feedback.selectOption("ready");
    await search.fill("no-queue-match-" + target.attemptId);
    await expect(page.getByText("No responses match your filters.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Reset filters", exact: true }).click();
    await expect(search).toHaveValue("");
    await expect(exam).toHaveValue("");
    await expect(feedback).toHaveValue("all");
    await expect(sort).toHaveValue("newest");
    await expect(card).toBeVisible();
    expect(queueRequests).toBe(0);

    const refreshed = page.waitForResponse((response) =>
      new URL(response.url()).pathname === queuePath && response.request().method() === "GET",
    );
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    expect((await refreshed).status()).toBe(200);
    await expect(card.getByText("1 / 2", { exact: true })).toBeVisible();
    await card.getByRole("link", { name: "Review response", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${uiPath}/${target.attemptId}/${target.versionId}/?$`));
    const panel = page.getByRole("region", { name: "AI-assisted short-answer feedback" });
    await expect(panel.getByText(/Suggested score:/)).toBeVisible();
    await expect(page.getByRole("spinbutton", { name: /Score/ })).toHaveValue("");
    await expectNoHorizontalOverflow(page);
    expect(runtimeErrors).toEqual([]);
  } finally {
    await context.close();
  }
}
