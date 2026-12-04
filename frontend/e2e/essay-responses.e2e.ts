import { randomUUID } from "node:crypto";
import { expect, test, type Page, type Route } from "@playwright/test";
import type { ExamAttempt, ExamQuestion, QuestionFeedback } from "../src/types/exam-api.types";
import type { CompletedQuestionReview } from "../src/types/exam-question-review.types";
import {
  answerControls,
  createAttempt,
  essayField,
  expectCurrentQuestion,
  expectNoHorizontalOverflow,
  expectUsableAnswerControls,
  loginLearner,
  loginViaApi,
  navigateToQuestion,
  responsePath,
  startEssayAttempt,
  submitCurrent,
} from "./helpers/essay-fixtures";

const hydrationPattern = /hydration|hydrating|server.rendered HTML|Minified React error #(?:418|423|425)\b/i;
const runtimeErrors = new WeakMap<Page, string[]>();

function responseFor(attempt: ExamAttempt, question: ExamQuestion) {
  return attempt.questions.find((item) => item.id === question.id)?.response ?? null;
}

function saveError(page: Page) {
  return page.getByRole("alert").filter({ hasText: "Changes not saved" });
}

async function expectSavedDraft(page: Page, readAttempt: () => Promise<ExamAttempt>, question: ExamQuestion, text: string) {
  await expect(page.getByText("Progress saved", { exact: true })).toBeVisible();
  await expect.poll(async () => responseFor(await readAttempt(), question)).toMatchObject({
    text_response: text, is_submitted: false,
  });
}

async function expectSavedPosition(page: Page, readAttempt: () => Promise<ExamAttempt>, question: ExamQuestion) {
  await expect.poll(async () => (await readAttempt()).current_position).toBe(question.position);
  // On the first question there may have been no position write at all.
  await expect(page.getByText("Saving progress…", { exact: true })).toHaveCount(0);
  await expect(saveError(page)).toHaveCount(0);
}

async function openReview(page: Page, attemptId: string) {
  await page.goto(`/exams/${attemptId}/review`);
  await expect(page.getByRole("heading", { name: "Question breakdown", exact: true })).toBeVisible();
  return page.getByRole("list", { name: "Completed exam questions", exact: true });
}

function essayReviewPath(attemptId: string, question: ExamQuestion) {
  return `/exams/${attemptId}/review/questions/${question.id}`;
}

async function expectEssayReviewContent(page: Page, question: ExamQuestion, count: number, text: string, status: "Pending Grading" | "Manually graded") {
  const heading = page.getByRole("heading", { name: `Question ${question.position} of ${count}`, exact: true });
  await expect(heading).toBeVisible();
  // The question list may remain mounted during App Router navigation.
  // Assert the status in the detail header, not the list or its filter.
  const header = page.locator("header").filter({ has: heading });
  await expect(header).toBeVisible();
  await expect(header.getByText("Completed exam · Read-only review", { exact: true })).toBeVisible();
  await expect(header.getByText(status, { exact: true })).toBeVisible();
  const original = page.getByRole("region", { name: question.question_text, exact: true });
  await expect(original.getByText("Essay response", { exact: true })).toBeVisible();
  await expect(original.getByRole("heading", { name: "Your answer", exact: true })).toBeVisible();
  // Locate the recorded paragraph independently of the essay's contents.
  const response = original.getByTestId("completed-written-response");
  await expect(response).toBeVisible();
  // Read the raw DOM text after the immutable response has rendered. Do not
  // use a whitespace-normalizing matcher or the browser-side property matcher.
  expect(await response.textContent()).toBe(text);
  await expect(response).toHaveCSS("white-space", "pre-wrap");
  await expect(response).toHaveCSS("overflow-wrap", "anywhere");
  await expect(page.getByRole("list", { name: "Recorded answer options", exact: true })).toHaveCount(0);
  await expect(original.getByRole("textbox")).toHaveCount(0);
  await expect(original.getByRole("checkbox")).toHaveCount(0);
  await expect(original.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Submit answer", exact: true })).toHaveCount(0);
  await expect(page.getByText(/PRIVATE_JHEP120_KEY/)).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
}

async function readEssayReview(page: Page, path: string, headers: Record<string, string>) {
  const response = await page.request.get(`/api/v1${path}`, { headers });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const detail = await response.json() as CompletedQuestionReview;
  expect(detail.question_type).toBe("essay");
  expect(detail.attempt_status).toBe("submitted");
  expect(detail.correct_option_ids).toBeNull();
  expect(detail.options).toEqual([]);
  expect(detail.submitted_response?.selected_option_ids).toEqual([]);
  expect(detail.submitted_response?.is_submitted).toBe(true);
  for (const field of ["expected_answer", "rubric", "criteria_markdown", "graded_by_id", "storage_key"]) {
    expect(JSON.stringify(detail)).not.toContain(`"${field}":`);
  }
  expect(JSON.stringify(detail)).not.toContain("PRIVATE_JHEP120_KEY");
  return detail;
}

// Scope validation/save errors to the named question region, and Finish
// errors to the answer-controls wrapper. Next.js has a separate role="alert"
// route announcer. Keep error-content, absence and hydration assertions intact.

test.beforeEach(({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  // Network errors are deliberately induced in failure-recovery tests. They
  // are not ignored as page exceptions; only console HTTP errors are allowed.
  page.on("console", (message) => {
    if (message.type() === "error" && hydrationPattern.test(message.text())) errors.push(message.text());
  });
});

test.afterEach(({ page }) => {
  expect(runtimeErrors.get(page) ?? [], "uncaught browser / hydration errors").toEqual([]);
});

for (const mode of ["immediate", "deferred"] as const) {
  test(`${mode}: mixed exam, out-of-order Finish and real manual grading`, async ({ page }, testInfo) => {
    const flow = await startEssayAttempt(page, mode);
    const { fixture, attempt, headers, readAttempt, readResults, fillAndSubmit } = flow;
    const essays = attempt.questions.filter((question) => question.question_type === "essay");
    // Randomization is real. Choose an essay that is NOT the final position.
    const finishOn = essays.find((question) => question.id !== attempt.questions.at(-1)?.id)!;
    const longText = `  First paragraph — café 😀.\n\nSecond paragraph preserves indentation.\n  ${"longword".repeat(60)}  `;
    for (const question of [...attempt.questions].reverse()) {
      if (question.id !== finishOn.id) await fillAndSubmit(question, longText);
    }
    await expect(page.getByRole("button", { name: "Finish Exam", exact: true })).toHaveCount(0);
    const reviewerToken = await loginViaApi(page, fixture.reviewer_email, fixture.reviewer_password);
    const reviewerHeaders = { Authorization: `Bearer ${reviewerToken}` };
    const queuePath = "/api/v1/admin/grading/pending?response_type=essay";
    const beforeQueue = await page.request.get(queuePath, { headers: reviewerHeaders });
    expect(beforeQueue.status()).toBe(200);
    const before = await beforeQueue.json() as { items: { attempt_id: string }[] };
    expect(before.items.filter((item) => item.attempt_id === attempt.attempt_id)).toHaveLength(0);

    await fillAndSubmit(finishOn, longText);
    const finish = answerControls(page).getByRole("button", { name: "Finish Exam", exact: true });
    await expect(finish).toBeFocused();
    await expect(page.getByRole("button", { name: "Finish Exam", exact: true })).toHaveCount(1);
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "4 of 4 questions submitted");
    await expectUsableAnswerControls(page);
    await testInfo.attach("all-answers-submitted", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
    const saved = await readAttempt();
    for (const essay of essays) {
      expect(saved.questions.find((question) => question.id === essay.id)?.response?.text_response).toBe(longText);
    }
    const detailPath = essayReviewPath(attempt.attempt_id, finishOn);
    // Individual answers are locked, but the attempt is not yet complete.
    const earlyReview = await page.request.get(`/api/v1${detailPath}`, { headers });
    expect(earlyReview.status()).toBe(409);
    expect(await earlyReview.text()).not.toContain("PRIVATE_JHEP120_KEY");
    await finish.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/exams/${attempt.attempt_id}/results$`));
    // Finishing submits written responses for review; it does not grade them.
    await expect(page.getByRole("heading", {
      level: 1,
      name: "Written responses awaiting review",
      exact: true,
    })).toBeVisible();
    await expect(page.getByRole("heading", {
      level: 1,
      name: "Practice exam complete",
      exact: true,
    })).toHaveCount(0);
    const results = await readResults();
    expect(results.grading_complete).toBe(false);
    expect(results.passed).toBeNull();
    expect(results.pending_manual_grading_count).toBe(3); // two essays + one short answer
    for (const essay of essays) {
      const result = results.questions?.find((question) => question.question_version_id === essay.id);
      expect(result?.status).toBe("pending_manual_grading");
      expect(result?.learner_response).toBe(longText);
      const row = page.getByRole("region", { name: "Question breakdown", exact: true })
        .getByRole("listitem").filter({ has: page.getByText(essay.question_text, { exact: true }) });
      await expect(row.getByText("Awaiting manual review", { exact: true })).toBeVisible();
      await expect(row.getByText(/^Score:/)).toHaveCount(0);
      const renderedResponse = row.locator("p").filter({ hasText: /^Your response:/ });
      await expect(renderedResponse).toHaveCSS("white-space", "pre-wrap");
      await expect(renderedResponse).toHaveCSS("overflow-wrap", "anywhere");
    }
    await expectNoHorizontalOverflow(page);
    const review = await openReview(page, attempt.attempt_id);
    for (const essay of essays) {
      const row = review.getByRole("listitem").filter({ has: page.getByRole("heading", { name: `Question ${essay.position}`, exact: true }) });
      await expect(row.getByText("Awaiting manual review", { exact: true })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
    const beforeReview = await readAttempt();
    const pendingDetail = await readEssayReview(page, detailPath, headers);
    expect(pendingDetail).toMatchObject({
      attempt_id: attempt.attempt_id, question_version_id: finishOn.id,
      question_status: "pending_manual_grading",
      submitted_response: { text_response: longText },
      grading: { outcome: "ungraded", feedback: null },
    });
    const otherToken = await loginViaApi(page, fixture.other_email, fixture.other_password);
    const denied = await page.request.get(`/api/v1${detailPath}`, { headers: { Authorization: `Bearer ${otherToken}` } });
    expect(denied.status()).toBe(404);
    expect(await denied.json()).toEqual({ detail: "Exam attempt not found" });

    await review.getByRole("link", { name: `Review question ${finishOn.position}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${detailPath}$`));
    await expectEssayReviewContent(page, finishOn, attempt.questions.length, longText, "Pending Grading");
    await expect(page.getByText(/Your answer is awaiting manual grading/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Grader feedback" })).toHaveCount(0);

    // finishOn was deliberately chosen before the last pinned position.
    const next = attempt.questions.find((question) => question.position === finishOn.position + 1)!;
    const navigation = page.getByRole("navigation", { name: "Review question navigation", exact: true });
    const nextLink = navigation.getByRole("link", { name: "Next question", exact: true });
    await expect(nextLink).toHaveAttribute("href", essayReviewPath(attempt.attempt_id, next));
    const nextBox = await nextLink.boundingBox();
    expect(nextBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await nextLink.click();
    await expect(page.getByRole("heading", { name: `Question ${next.position} of ${attempt.questions.length}`, exact: true })).toBeVisible();
    await navigation.getByRole("link", { name: "Previous question", exact: true }).click();
    await expectEssayReviewContent(page, finishOn, attempt.questions.length, longText, "Pending Grading");
    await page.reload();
    await expectEssayReviewContent(page, finishOn, attempt.questions.length, longText, "Pending Grading");
    const afterReview = await readAttempt();
    expect(afterReview.recovery_revision).toBe(beforeReview.recovery_revision);
    expect(afterReview.current_position).toBe(beforeReview.current_position);
    expect(responseFor(afterReview, finishOn)).toEqual(responseFor(beforeReview, finishOn));
    expect(await readResults()).toEqual(results);
    await page.getByRole("link", { name: "Back to questions", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Question breakdown", exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/exams/${attempt.attempt_id}/results/?#question-breakdown$`));
    await testInfo.attach("pending-results", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

    const queue = await page.request.get(queuePath, { headers: reviewerHeaders });
    expect(queue.status()).toBe(200);
    const queued = await queue.json() as { items: { attempt_id: string }[] };
    expect(queued.items.filter((item) => item.attempt_id === attempt.attempt_id)).toHaveLength(2);
    const grade = await page.request.post(`/api/v1/admin/grading/responses/${attempt.attempt_id}/${finishOn.id}/grade`, {
      headers: reviewerHeaders, data: { score: 1, feedback: "Clear explanation. Add more detail about recovery." },
    });
    expect(grade.status()).toBe(200);
    const updated = await readResults();
    expect(updated.questions?.find((question) => question.question_version_id === finishOn.id)).toMatchObject({
      status: "graded", outcome: "manually_graded", points_earned: 1, max_points: 2,
      learner_response: longText,
    });
    await page.reload();
    await expect(page.getByText("Feedback: Clear explanation. Add more detail about recovery.", { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const updatedReview = await openReview(page, attempt.attempt_id);
    const gradedRow = updatedReview.getByRole("listitem").filter({ has: page.getByRole("heading", { name: `Question ${finishOn.position}`, exact: true }) });
    await page.getByLabel("Filter by status", { exact: true }).selectOption("manually_graded");
    await expect(gradedRow.getByText("Partial credit", { exact: true })).toBeVisible();
    await expect(gradedRow.getByText("Score: 1/2", { exact: true })).toBeVisible();
    const gradedDetail = await readEssayReview(page, detailPath, headers);
    expect(gradedDetail).toMatchObject({
      question_status: "manually_graded",
      submitted_response: { text_response: longText },
      grading: { outcome: "manually_graded", points_earned: 1, max_points: 2, feedback: "Clear explanation. Add more detail about recovery." },
    });
    expect(gradedDetail.submitted_response).toEqual(pendingDetail.submitted_response);
    await gradedRow.getByRole("link", { name: `Review question ${finishOn.position}`, exact: true }).click();
    await expectEssayReviewContent(page, finishOn, attempt.questions.length, longText, "Manually graded");
    const feedback = page.getByRole("region", { name: "Grader feedback", exact: true });
    await expect(feedback.getByText("Score: 1 / 2", { exact: true })).toBeVisible();
    await expect(feedback.getByText("Clear explanation. Add more detail about recovery.", { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    expect(await readResults()).toEqual(updated);
  });
}

test("keyboard entry, draft navigation and flags remain independent", async ({ page }, testInfo) => {
  const { attempt, readAttempt } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question, index) => question.question_type === "essay" && index < attempt.questions.length - 1)!;
  const index = attempt.questions.findIndex((question) => question.id === essay.id);
  await navigateToQuestion(page, attempt, essay, true);
  await expect(essayField(page)).toHaveAccessibleDescription(/Submitting locks this answer/);
  await expect(essayField(page)).toHaveAccessibleDescription(/Drafts save automatically/);
  await expect(answerControls(page).getByRole("button", { name: "Submit answer", exact: true })).toBeDisabled();
  await essayField(page).fill("First paragraph.");
  await essayField(page).press("Enter");
  await essayField(page).press("Enter");
  await essayField(page).pressSequentially("Second paragraph.");
  const draft = "First paragraph.\n\nSecond paragraph.";
  await expect(essayField(page)).toHaveValue(draft);
  // Enter remains text entry, not implicit submission. A saved draft is not a locked answer.
  await expectSavedDraft(page, readAttempt, essay, draft);
  await expect(essayField(page)).toHaveCSS("font-size", "16px");
  await essayField(page).press("Tab");
  await expect(answerControls(page).getByRole("button", { name: index === 0 ? "Next without submitting" : "Previous", exact: true })).toBeFocused();
  const flag = page.getByRole("button", { name: "Flag for Review", exact: true });
  await flag.focus();
  await flag.press("Enter");
  await expect(page.getByRole("button", { name: "Flagged for Review", exact: true })).toHaveAttribute("aria-pressed", "true");
  await answerControls(page).getByRole("button", { name: "Next without submitting", exact: true }).press("Enter");
  await expectCurrentQuestion(page, attempt.questions[index + 1]);
  await answerControls(page).getByRole("button", { name: "Previous", exact: true }).press("Enter");
  await expect(essayField(page)).toHaveValue(draft);
  await expect(page.getByRole("heading", { level: 1, name: `Question ${index + 1} of 4`, exact: true })).toBeFocused();

  if ((page.viewportSize()?.width ?? 1440) < 768) {
    const trigger = page.getByRole("button", { name: /^Question navigation ·/i });
    await trigger.focus();
    await trigger.press("Enter");
    const panel = page.getByRole("region", { name: "Mobile question navigation", exact: true });
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: /^Question 1(?:,|$)/ }).press("Escape");
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();
  }
  const other = attempt.questions.find((question) => question.id !== essay.id)!;
  await navigateToQuestion(page, attempt, other, true);
  await navigateToQuestion(page, attempt, essay, true);
  await expect(essayField(page)).toHaveValue(draft);
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "0 of 4 questions submitted");
  const saved = (await readAttempt()).questions.find((question) => question.id === essay.id);
  expect(saved?.flagged_for_review).toBe(true);
  expect(saved?.response).toMatchObject({ is_submitted: false, text_response: draft });
  await expectUsableAnswerControls(page);
  await testInfo.attach("essay-draft", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});

test("blank, oversized and Unicode boundary values are validated without truncation", async ({ page }) => {
  const { attempt, headers, readAttempt } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question) => question.question_type === "essay")!;
  await navigateToQuestion(page, attempt, essay);
  const submit = answerControls(page).getByRole("button", { name: "Submit answer", exact: true });
  await essayField(page).fill(" \n\t ");
  await expect(submit).toBeDisabled();
  const blank = await page.request.post(responsePath(attempt, essay), { headers, data: { text_response: " \n\t " } });
  expect(blank.status()).toBe(422);
  const tooLong = "😀".repeat(10_001);
  await essayField(page).fill(tooLong);
  await expect(essayField(page)).toHaveValue(tooLong);
  await expect(page.getByText("10,001 / 10,000 characters", { exact: true })).toBeVisible();
  await expect(essayField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(submit).toBeDisabled();
  await expect(page.getByRole("region", { name: essay.question_text, exact: true }).getByRole("alert")).toContainText("your text has not been cut off");
  const rejected = await page.request.post(responsePath(attempt, essay), { headers, data: { text_response: tooLong } });
  expect(rejected.status()).toBe(422);
  // The local writer must reject oversized drafts without truncating them.
  await expect(saveError(page)).toBeVisible();
  expect(responseFor(await readAttempt(), essay)).toBeNull();
  const boundary = "😀".repeat(10_000);
  await essayField(page).fill(boundary);
  await expect(page.getByText("10,000 / 10,000 characters", { exact: true })).toBeVisible();
  await expect(essayField(page)).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByRole("region", { name: essay.question_text, exact: true }).getByRole("alert")).toHaveCount(0);
  await expect(submit).toBeEnabled();
  await page.getByRole("button", { name: "Retry saving", exact: true }).click();
  await expectSavedDraft(page, readAttempt, essay, boundary);
  await submitCurrent(page, attempt, essay);
  expect((await readAttempt()).questions.find((question) => question.id === essay.id)?.response?.text_response).toBe(boundary);
  await expectNoHorizontalOverflow(page);
});

test("a failed draft save blocks submission and preserves both essays", async ({ page }) => {
  const { attempt, readAttempt } = await startEssayAttempt(page);
  const [essay, other] = attempt.questions.filter((question) => question.question_type === "essay");
  await navigateToQuestion(page, attempt, other);
  await essayField(page).fill("Other question draft");
  await expectSavedDraft(page, readAttempt, other, "Other question draft");
  await navigateToQuestion(page, attempt, essay);
  await expectSavedPosition(page, readAttempt, essay);
  const draftUrl = `**${responsePath(attempt, essay).replace(/\/submit$/, "")}`;
  const submitUrl = responsePath(attempt, essay);
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === submitUrl) posts++;
  });
  // Hold the PUT failure until the test explicitly allows retries.
  await page.route(draftUrl, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Injected draft save failure" }) }));
  const original = "  First draft\n\nNever discard me.  ";
  await essayField(page).fill(original);
  await expect(saveError(page)).toBeVisible();
  await expect(page.getByText("Pending changes backed up on this device.", { exact: true })).toBeVisible();
  await answerControls(page).getByRole("button", { name: "Submit answer", exact: true }).click();
  await expect(page.getByRole("region", { name: essay.question_text, exact: true }).getByRole("alert")).toContainText("Save your progress before submitting");
  await expect(essayField(page)).not.toHaveAttribute("readonly", "");
  await expect(essayField(page)).toHaveValue(original);
  expect(posts).toBe(0);
  expect(responseFor(await readAttempt(), essay)).toBeNull();
  const edited = "  Edited after failure.\n\nSafe to retry.  ";
  await essayField(page).fill(edited);
  await navigateToQuestion(page, attempt, other);
  await expect(essayField(page)).toHaveValue("Other question draft");
  await navigateToQuestion(page, attempt, essay);
  await expect(essayField(page)).toHaveValue(edited);
  await page.unroute(draftUrl);
  await page.getByRole("button", { name: "Retry saving", exact: true }).click();
  await expectSavedDraft(page, readAttempt, essay, edited);
  await submitCurrent(page, attempt, essay);
  expect(responseFor(await readAttempt(), essay)).toMatchObject({ is_submitted: true, text_response: edited });
  expect(posts).toBe(1);
});

test("a failed submission keeps the server-saved draft editable", async ({ page }) => {
  const { attempt, readAttempt } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question) => question.question_type === "essay")!;
  await navigateToQuestion(page, attempt, essay);
  const draft = "  Saved, but not submitted.\n\nRetry safely.  ";
  await essayField(page).fill(draft);
  await expectSavedDraft(page, readAttempt, essay, draft);
  await page.route(`**${responsePath(attempt, essay)}`, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Injected submission failure" }) }), { times: 1 });
  await answerControls(page).getByRole("button", { name: "Submit answer", exact: true }).click();
  await expect(page.getByRole("region", { name: essay.question_text, exact: true }).getByRole("alert")).toContainText("Your response is still here");
  await expect(essayField(page)).not.toHaveAttribute("readonly", "");
  await expect(essayField(page)).toHaveValue(draft);
  expect(responseFor(await readAttempt(), essay)).toMatchObject({ is_submitted: false, text_response: draft });
  await submitCurrent(page, attempt, essay);
  expect(responseFor(await readAttempt(), essay)).toMatchObject({ is_submitted: true, text_response: draft });
});

test("lost success confirmation can be retried without rewriting the saved essay", async ({ page }) => {
  const { attempt, readAttempt, headers } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question) => question.question_type === "essay")!;
  await navigateToQuestion(page, attempt, essay);
  const text = "  Stored even if the success response is lost.\n\nRetry exactly this.  ";
  await essayField(page).fill(text);
  await expectSavedDraft(page, readAttempt, essay, text);
  let stored: QuestionFeedback | undefined;
  await page.route(`**${responsePath(attempt, essay)}`, async (route) => {
    const response = await route.fetch({ maxRetries: 0 });
    expect(response.status()).toBe(200);
    stored = await response.json() as QuestionFeedback;
    await route.abort("failed");
  }, { times: 1 });
  await answerControls(page).getByRole("button", { name: "Submit answer", exact: true }).click();
  await expect(page.getByRole("region", { name: essay.question_text, exact: true }).getByRole("alert")).toContainText("Your response is still here");
  await expect(essayField(page)).toHaveValue(text);
  expect((await readAttempt()).questions.find((question) => question.id === essay.id)?.response?.is_submitted).toBe(true);
  const committed = await readAttempt();
  expect(stored?.question_submitted_at).toBeTruthy();
  // Retrying with the old revision may yield 409. The UI must confirm the
  // authoritative locked response without writing it again.
  await answerControls(page).getByRole("button", { name: "Submit answer", exact: true }).click();
  await expect(essayField(page)).toHaveAttribute("readonly", "");
  await expect(page.getByRole("status").filter({ hasText: "Answer submitted. Pending feedback." })).toBeVisible();
  expect(await readAttempt()).toEqual(committed);
  // A replay at the current revision is idempotent as well; the GET contract
  // has answered_at but does not expose question_submitted_at.
  const replay = await page.request.post(responsePath(attempt, essay), {
    headers, data: { text_response: text, expected_revision: committed.recovery_revision },
  });
  expect(replay.status()).toBe(200);
  const confirmation = await replay.json() as QuestionFeedback;
  expect(confirmation.question_submitted_at).toBe(stored?.question_submitted_at);
  expect(await readAttempt()).toEqual(committed);
  const rows = (await readAttempt()).questions.filter((question) => question.id === essay.id);
  expect(rows).toHaveLength(1);
  expect(rows[0].response?.text_response).toBe(text);
});

test("pending submission blocks duplicate clicks, edits and navigation", async ({ page }) => {
  const { attempt, readAttempt } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question, index) => question.question_type === "essay" && index < 3)!;
  await navigateToQuestion(page, attempt, essay);
  await essayField(page).fill("One request only");
  await expectSavedDraft(page, readAttempt, essay, "One request only");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let requests = 0;
  const url = `**${responsePath(attempt, essay)}`;
  const handler = async (route: Route) => { requests += 1; await gate; await route.continue(); };
  await page.route(url, handler);
  try {
    await answerControls(page).getByRole("button", { name: "Submit answer", exact: true }).dblclick();
    await expect(page.getByRole("status").filter({ hasText: "Submitting your answer…" })).toBeVisible();
    await expect(essayField(page)).toHaveAttribute("readonly", "");
    await expect(essayField(page)).toHaveAttribute("aria-busy", "true");
    await expect(answerControls(page).getByRole("button", { name: "Submitting...", exact: true })).toBeDisabled();
    await expect(answerControls(page).getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
    await expect(answerControls(page).getByRole("button", { name: "Next without submitting", exact: true })).toBeDisabled();
    await expect.poll(() => requests).toBe(1);
    expect(responseFor(await readAttempt(), essay)).toMatchObject({ is_submitted: false, text_response: "One request only" });
    await expectNoHorizontalOverflow(page);
  } finally {
    release();
  }
  await expect(page.getByRole("status").filter({ hasText: "Answer submitted. Pending feedback." })).toBeVisible();
  await expect(answerControls(page).getByRole("button", { name: "Next Question", exact: true })).toBeFocused();
  await page.unroute(url, handler);
  expect(requests).toBe(1);
});

test("a real second-tab conflict preserves the authoritative answer and the local device copy", async ({ page, context }) => {
  const { fixture, attempt, readAttempt } = await startEssayAttempt(page);
  const [essay, other] = attempt.questions.filter((question) => question.question_type === "essay");
  const unsent = "  Local draft that must remain copyable.\n\nKeep this too.  ";
  await navigateToQuestion(page, attempt, other);
  await essayField(page).fill("Draft on another question");
  await expectSavedDraft(page, readAttempt, other, "Draft on another question");
  await navigateToQuestion(page, attempt, essay);
  await expectSavedPosition(page, readAttempt, essay);
  const second = await context.newPage();
  second.on("pageerror", (error) => runtimeErrors.get(page)?.push(`Second tab: ${error.message}`));
  try {
    await loginLearner(second, fixture);
    await second.goto(`/exams/${attempt.attempt_id}`);
    await expectCurrentQuestion(second, essay);
    await essayField(second).fill("Saved from the other tab");
    await expectSavedDraft(second, readAttempt, essay, "Saved from the other tab");
    await submitCurrent(second, attempt, essay);
    const authoritative = await readAttempt();
    await second.close();
    // The first tab still holds the older revision. A stale PUT must not
    // overwrite a locked answer, and its exact text must remain reviewable.
    await essayField(page).fill(unsent);
    await expect(saveError(page)).toBeVisible();
    await expect(page.getByText("Pending changes backed up on this device.", { exact: true })).toBeVisible();
    await expect(essayField(page)).toHaveValue(unsent);
    await expect(page.getByRole("button", { name: "Retry saving", exact: true })).toHaveCount(0);
    expect(await readAttempt()).toEqual(authoritative);
    await page.getByRole("button", { name: "Review device copy", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Recover unsaved progress", exact: true })).toBeFocused();
    await expect(page.getByText("Saved progress has changed", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Restore this copy", exact: true })).toHaveCount(0);
    const local = page.getByText(unsent, { exact: true });
    await expect(local).toBeVisible();
    expect(await local.textContent()).toBe(unsent);
    await expect(page.getByText("Saved from the other tab", { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Continue with saved progress", exact: true }).click();
    await expect(essayField(page)).toHaveValue("Saved from the other tab");
    await expect(essayField(page)).toHaveAttribute("readonly", "");
    expect(await readAttempt()).toEqual(authoritative);
    await navigateToQuestion(page, attempt, other);
    await expect(essayField(page)).toHaveValue("Draft on another question");
    expect(responseFor(await readAttempt(), essay)).toEqual(responseFor(authoritative, essay));
  } finally {
    if (!second.isClosed()) await second.close();
  }
});

test("autosaved essay survives refresh and Save and leave without being submitted", async ({ page }) => {
  const { attempt, readAttempt } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question) => question.question_type === "essay")!;
  await navigateToQuestion(page, attempt, essay);
  const draft = "  First paragraph — café 😀.\n\n  Second paragraph.  ";
  await essayField(page).fill(draft);
  await expectSavedDraft(page, readAttempt, essay, draft);
  await expectSavedPosition(page, readAttempt, essay);
  await page.reload();
  await expectCurrentQuestion(page, essay);
  await expect(essayField(page)).toHaveValue(draft);
  await expect(essayField(page)).not.toHaveAttribute("readonly", "");
  const revised = draft + "\nAnother line.  ";
  await essayField(page).fill(revised);
  await page.getByRole("button", { name: "Save and leave", exact: true }).click();
  await expect(page).toHaveURL(/\/categories\/?$/);
  const saved = await readAttempt();
  expect(saved.status).toBe("in_progress");
  expect(saved.current_position).toBe(essay.position);
  expect(responseFor(saved, essay)).toMatchObject({ text_response: revised, is_submitted: false });
  const card = page.getByRole("region", { name: "Continue learning" });
  await card.getByRole("button", { name: /^Continue exam/ }).click();
  await expect(page).toHaveURL(new RegExp(`/exams/${attempt.attempt_id}/?$`));
  await expectCurrentQuestion(page, essay);
  await expect(essayField(page)).toHaveValue(revised);
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "0 of 4 questions submitted");
  await expectUsableAnswerControls(page);
});

test("unsaved essay device copy survives tab closure and explicit restore", async ({ page, context }) => {
  const { fixture, attempt, readAttempt } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question) => question.question_type === "essay")!;
  await navigateToQuestion(page, attempt, essay);
  await expectSavedPosition(page, readAttempt, essay);
  // Block all draft saves for this essay on this page only, then actually close it.
  await page.route(`**${responsePath(attempt, essay).replace(/\/submit$/, "")}`, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Injected device recovery failure" }) }));
  const draft = "  Unsaved text — 日本語 😀.\n\n  Keep spacing.  ";
  await essayField(page).fill(draft);
  await expect(saveError(page)).toBeVisible();
  await expect(page.getByText("Pending changes backed up on this device.", { exact: true })).toBeVisible();
  const before = await readAttempt();
  expect(responseFor(before, essay)).toBeNull();
  await page.close({ runBeforeUnload: false });
  const returned = await context.newPage();
  returned.on("pageerror", (error) => runtimeErrors.get(page)?.push(`Restored tab: ${error.message}`));
  try {
    const renewedToken = await loginLearner(returned, fixture);
    await returned.goto(`/exams/${attempt.attempt_id}`);
    await expect(returned.getByRole("heading", { name: "Recover unsaved progress", exact: true })).toBeFocused();
    await expect(returned.getByText("Ready to restore", { exact: true })).toBeVisible();
    const local = returned.getByText(draft, { exact: true });
    await expect(local).toBeVisible();
    expect(await local.textContent()).toBe(draft);
    const readReturnedAttempt = async (): Promise<ExamAttempt> => {
      const response = await returned.request.get(`/api/v1/exams/${attempt.attempt_id}`, { headers: { Authorization: `Bearer ${renewedToken}` } });
      expect(response.status()).toBe(200);
      return await response.json() as ExamAttempt;
    };
    expect(await readReturnedAttempt()).toEqual(before);
    await expectNoHorizontalOverflow(returned);
    await returned.getByRole("button", { name: "Restore this copy", exact: true }).click();
    await expectCurrentQuestion(returned, essay);
    await expect(essayField(returned)).toHaveValue(draft);
    await expectSavedDraft(returned, readReturnedAttempt, essay, draft);
    await expect(essayField(returned)).not.toHaveAttribute("readonly", "");
    await returned.reload();
    await expectCurrentQuestion(returned, essay);
    await expect(essayField(returned)).toHaveValue(draft);
    await expectNoHorizontalOverflow(returned);
    await submitCurrent(returned, attempt, essay);
    expect(responseFor(await readReturnedAttempt(), essay)).toMatchObject({ text_response: draft, is_submitted: true });
  } finally {
    await returned.close();
  }
});

test("submitted markup-looking text survives reload as plain, read-only text", async ({ page }) => {
  const { attempt, headers } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question) => question.question_type === "essay")!;
  const text = '<script>window.__essayExecuted = true</script>\n\n<img src=x onerror="window.__essayExecuted=true">  ';
  await navigateToQuestion(page, attempt, essay);
  await essayField(page).fill(text);
  await submitCurrent(page, attempt, essay);
  await page.reload();
  await expectCurrentQuestion(page, essay);
  await expect(essayField(page)).toHaveValue(text);
  await expect(essayField(page)).toHaveAttribute("readonly", "");
  await expect(essayField(page)).toBeEnabled();
  await essayField(page).focus();
  await expect(essayField(page)).toBeFocused();
  expect(await page.evaluate(() => Object.prototype.hasOwnProperty.call(window, "__essayExecuted"))).toBe(false);
  const overwrite = await page.request.post(responsePath(attempt, essay), { headers, data: { text_response: "Overwrite" } });
  expect(overwrite.status()).toBe(409);
  await expect(page.getByText("Incorrect answer.", { exact: true })).toHaveCount(0);
});

test("the real API isolates learners, attempts and assigned question versions", async ({ page }) => {
  const { fixture, attempt, headers, readAttempt } = await startEssayAttempt(page);
  const essay = attempt.questions.find((question) => question.question_type === "essay")!;
  const otherToken = await loginViaApi(page, fixture.other_email, fixture.other_password);
  const otherHeaders = { Authorization: `Bearer ${otherToken}` };
  const foreignRead = await page.request.get(`/api/v1/exams/${attempt.attempt_id}`, { headers: otherHeaders });
  expect(foreignRead.status()).toBe(404);
  const foreignWrite = await page.request.post(responsePath(attempt, essay), { headers: otherHeaders, data: { text_response: "Not mine" } });
  expect(foreignWrite.status()).toBe(404);
  const wrongVersion = await page.request.post(`/api/v1/exams/${attempt.attempt_id}/responses/${randomUUID()}/submit`, { headers, data: { text_response: "Unassigned" } });
  expect(wrongVersion.status()).toBe(404);
  const otherAttempt = await createAttempt(page, fixture, otherToken);
  const sharedVersion = otherAttempt.questions.find((question) => question.id === essay.id)!;
  expect(sharedVersion).toBeTruthy();
  const otherSaved = await page.request.post(responsePath(otherAttempt, sharedVersion), { headers: otherHeaders, data: { text_response: "Other learner's own answer" } });
  expect(otherSaved.status()).toBe(200);
  expect((await readAttempt()).questions.find((question) => question.id === essay.id)?.response).toBeFalsy();
  const deniedQueue = await page.request.get("/api/v1/admin/grading/pending?response_type=essay", { headers });
  expect(deniedQueue.status()).toBe(403);
});

test("lost Finish confirmation recovers on retry and completed attempts stay read-only", async ({ page }) => {
  const { attempt, headers, readAttempt, readResults, fillAndSubmit } = await startEssayAttempt(page);
  for (const question of attempt.questions) await fillAndSubmit(question);
  const finishPath = `/api/v1/exams/${attempt.attempt_id}/submit`;
  await page.route(`**${finishPath}`, async (route) => {
    const response = await route.fetch({ maxRetries: 0 });
    expect(response.status()).toBe(200);
    await route.abort("failed");
  }, { times: 1 });
  await answerControls(page).getByRole("button", { name: "Finish Exam", exact: true }).click();
  await expect(answerControls(page).locator("..").getByRole("alert")).toBeVisible();
  expect((await readAttempt()).status).toBe("submitted");
  const before = await readResults();
  await answerControls(page).getByRole("button", { name: "Finish Exam", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/exams/${attempt.attempt_id}/results$`));
  expect((await readResults()).questions).toEqual(before.questions);
  await page.goto(`/exams/${attempt.attempt_id}`);
  await expect(page.getByText("This exam has been submitted. Answers are read-only.", { exact: true })).toBeVisible();
  const essay = attempt.questions.find((question) => question.question_type === "essay")!;
  await navigateToQuestion(page, attempt, essay);
  await expect(essayField(page)).toHaveAttribute("readonly", "");
  await expect(page.getByRole("status").filter({ hasText: "Answer submitted. View results for feedback." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit answer", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Finish Exam", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Flag for Review", exact: true })).toBeDisabled();
  const closedWrite = await page.request.post(responsePath(attempt, essay), { headers, data: { text_response: "After finish" } });
  expect(closedWrite.status()).toBe(409);
  await page.getByRole("button", { name: "View results", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/exams/${attempt.attempt_id}/results$`));
});
