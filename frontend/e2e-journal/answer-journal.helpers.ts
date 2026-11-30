import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { ExamCreatedResponse, ExamQuestion } from "../src/types/exam-api.types";
import type { CompletedQuestionReview } from "../src/types/exam-question-review.types";
import type { SavedQuestion, SavedQuestionPage, SavedQuestionState } from "../src/types/journal.types";

export type Headers = { Authorization: string };
export type Fixture = {
  email: string; password: string; certification_id: string; category_id: string;
  practice_exam_id: string; question_count: number;
};
export type MixedFixture = Fixture & {
  exam_name: string;
  versions: Record<"single_correct" | "single_wrong" | "single_unanswered" | "multi_correct" | "multi_partial" | "written", string>;
};
export const journalApi = "/api/v1/journal";
export const privateAnswer = "JHEP-200 private original answer: Δx² · 日本語 · مرحبا.";
export const savePath = (id: string, version: string) => `${journalApi}/attempts/${id}/questions/${version}`;
export const detailPath = (id: string, version: string) => `/exams/${id}/review/questions/${version}`;
export const savedList = (page: Page) => page.getByRole("list", { name: "Saved questions", exact: true });
export const saveControls = (page: Page) => page.getByRole("region", { name: "Save this question", exact: true });
export const entryRow = (page: Page, entry: Pick<SavedQuestion, "attempt_id" | "question_version_id">) => savedList(page)
  .getByRole("listitem").filter({ has: page.locator(`a[href^="${detailPath(entry.attempt_id, entry.question_version_id)}?"]`) });

export function localCommand<T>(module: string, ...args: string[]): T {
  const python = process.env.JHEP200_BACKEND_PYTHON;
  if (!python || process.env.JHEP200_LOCAL_CONFIRMED !== "1") {
    throw new Error("Run checkpoint-3 check.py with --confirm-local.");
  }
  const result = spawnSync(python, ["-m", module, "--confirm-local", ...args], {
    cwd: path.resolve(process.cwd(), "../backend"), env: process.env,
    encoding: "utf8", timeout: 60_000,
  });
  if (result.error || result.status !== 0) {
    // Never include stdout: seed output contains fresh fixture credentials.
    throw new Error(`Local fixture command failed: ${result.error?.message ?? result.stderr}`);
  }
  return JSON.parse(result.stdout) as T;
}
export const simpleFixture = (mode = "immediate") => localCommand<Fixture>("scripts.seed_navigation_e2e", "--mode", mode);
export const mixedFixture = (mode = "deferred") => localCommand<MixedFixture>("scripts.seed_exam_history_e2e", "--mode", mode);
export const snapshot = (id: string) => localCommand<unknown>("scripts.answer_journal_e2e_support", "--snapshot", id);

export async function json<T>(request: APIRequestContext, url: string, headers: Headers, method = "GET", data?: unknown, status = 200): Promise<T> {
  const response = await request.fetch(url, { headers, method, data });
  expect(response.status(), `${method} ${url}`).toBe(status);
  return await response.json() as T;
}
export async function login(page: Page, fixture: Fixture): Promise<Headers> {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(fixture.email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/categories\/?$/);
  const token = await page.evaluate(() => sessionStorage.getItem("jhep_auth_token"));
  if (!token) throw new Error("The real sign-in did not establish a session");
  return { Authorization: `Bearer ${token}` };
}
export async function navigation(page: Page): Promise<Locator> {
  const toggle = page.getByRole("button", { name: "Open navigation menu", exact: true });
  if (await toggle.isVisible()) {
    await toggle.click();
    return page.getByRole("complementary", { name: "Mobile navigation" });
  }
  return page.getByRole("navigation", { name: "Main navigation", exact: true });
}
export async function openJournal(page: Page) {
  const nav = await navigation(page);
  await nav.getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page).toHaveURL(/\/journal\/?$/);
  await expect(page.getByRole("heading", { name: "My Answer Journal", exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Mobile navigation" })).toHaveCount(0);
}
export async function logout(page: Page) {
  const nav = await navigation(page);
  // The desktop logout is outside the navigation landmark; mobile is inside its aside.
  const action = await page.getByRole("complementary", { name: "Mobile navigation" }).count()
    ? nav.getByRole("button", { name: "Log Out", exact: true })
    : page.getByRole("button", { name: "Log Out", exact: true });
  await expect(action).toBeVisible();
  await action.focus();
  await action.press("Enter");
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("jhep_auth_token"))).toBeNull();
}
export async function createAttempt(page: Page, fixture: Fixture, headers: Headers) {
  const attempt = await json<ExamCreatedResponse>(page.request, "/api/v1/exams", headers, "POST", {
    certification_id: fixture.certification_id, category_id: fixture.category_id,
    practice_exam_id: fixture.practice_exam_id, question_count: fixture.question_count,
  }, 201);
  expect(attempt.questions).toHaveLength(fixture.question_count);
  return attempt;
}
export async function submitAnswer(page: Page, id: string, question: ExamQuestion, headers: Headers, positions: number[] | string) {
  const data = typeof positions === "string" ? { text_response: positions } : {
    selected_option_ids: positions.map((position) => {
      const option = question.options.find((item) => item.position === position);
      if (!option) throw new Error(`Missing fixture option ${position}`);
      return option.id;
    }),
  };
  await json(page.request, `/api/v1/exams/${id}/responses/${question.id}/submit`, headers, "POST", data);
}
export async function finalize(page: Page, id: string, headers: Headers) {
  const result = await json<{ status: string }>(page.request, `/api/v1/exams/${id}/submit`, headers, "POST");
  expect(result.status).toBe("submitted");
}
export async function completeSimple(page: Page, fixture: Fixture, headers: Headers, correct = true) {
  const attempt = await createAttempt(page, fixture, headers);
  for (const question of attempt.questions) await submitAnswer(page, attempt.attempt_id, question, headers, [correct ? 1 : 2]);
  await finalize(page, attempt.attempt_id, headers);
  return attempt;
}
export async function completeMixed(page: Page, fixture: MixedFixture, headers: Headers) {
  const attempt = await createAttempt(page, fixture, headers);
  for (const question of attempt.questions) {
    if (question.id === fixture.versions.single_unanswered) continue;
    const answer = question.id === fixture.versions.written ? privateAnswer
      : question.id === fixture.versions.single_wrong ? [2]
      : question.id === fixture.versions.multi_correct ? [1, 3] : [1];
    await submitAnswer(page, attempt.attempt_id, question, headers, answer);
  }
  await finalize(page, attempt.attempt_id, headers);
  return attempt;
}
export async function readJournal(page: Page, headers: Headers, offset = 0, limit = 20) {
  const response = await page.request.get(`${journalApi}?limit=${limit}&offset=${offset}`, { headers });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  const payload = await response.json() as SavedQuestionPage;
  expect(Object.keys(payload).sort()).toEqual(["items", "limit", "offset", "total"]);
  for (const item of payload.items) {
    expect(Object.keys(item).sort()).toEqual([
      "attempt_id", "certification_name", "id", "position", "preview", "question_count",
      "question_type", "question_version_id", "saved_at", "source_exam_name", "status", "submitted_at",
    ]);
  }
  return payload;
}
export async function save(page: Page, headers: Headers, id: string, version: string) {
  const state = await json<SavedQuestionState>(page.request, savePath(id, version), headers, "PUT");
  expect(state.saved).toBe(true);
  if (!state.saved) throw new Error("Expected a persisted bookmark");
  return state;
}
export const review = (page: Page, headers: Headers, id: string, version: string) =>
  json<CompletedQuestionReview>(page.request, `/api/v1${detailPath(id, version)}`, headers);
export async function removeEntry(page: Page, headers: Headers, entryId: string) {
  expect((await page.request.delete(`${journalApi}/${entryId}`, { headers })).status()).toBe(204);
}
export async function expectNoOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
export async function expectTouchTarget(locator: Locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
}
export function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}
