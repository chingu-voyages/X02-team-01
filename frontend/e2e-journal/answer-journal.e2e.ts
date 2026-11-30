import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { SavedQuestionState } from "../src/types/journal.types";
import {
  completeMixed, completeSimple, createAttempt, detailPath, entryRow,
  expectNoOverflow, expectTouchTarget, finalize, gate, journalApi, json,
  localCommand, login, logout, mixedFixture, openJournal, privateAnswer,
  readJournal, removeEntry, review, save, saveControls, savedList, savePath,
  simpleFixture, snapshot, submitAnswer,
} from "./answer-journal.helpers";

const browserErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydration|hydrating|server.rendered HTML|Minified React error #(?:418|423|425)\b/i.test(message.text())) errors.push(message.text());
  });
});
test.afterEach(({ page }) => expect(browserErrors.get(page) ?? [], "uncaught browser/hydration errors").toEqual([]));

test.describe("JHEP-200 real-backend answer journal", () => {
  test("empty state, save, revisit, refresh, new sign-in and safe removal preserve all attempt rows", async ({ page }) => {
    const fixture = simpleFixture();
    let headers = await login(page, fixture);
    await openJournal(page);
    await expect(page.getByRole("heading", { name: "No saved questions yet" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Review completed exams" })).toHaveAttribute("href", "/history");
    const attempt = await completeSimple(page, fixture, headers);
    const question = attempt.questions[0];
    const id = attempt.attempt_id;
    const before = snapshot(id);
    const original = await review(page, headers, id, question.id);
    const examWrites: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/v1/exams/") && !["GET", "HEAD", "OPTIONS"].includes(request.method())) examWrites.push(request.method());
    });
    // Enter through the existing completed-exam question list, not a new screen.
    await page.goto(`/exams/${id}/review`);
    await page.locator(`a[href="${detailPath(id, question.id)}"]`).click();
    await expect(page.getByRole("heading", { name: original.question_text, exact: true })).toBeVisible();
    await expect(saveControls(page).getByRole("button", { name: "Save question", exact: true })).toBeEnabled();
    await saveControls(page).getByRole("button", { name: "Save question", exact: true }).click();
    await expect(saveControls(page).getByRole("status")).toHaveText("Saved to your journal.");
    const first = (await readJournal(page, headers)).items[0];
    expect(first).toMatchObject({ attempt_id: id, question_version_id: question.id, status: "correct" });
    await saveControls(page).getByRole("link", { name: "Open journal" }).click();
    await expect(page, "Open journal navigation completed").toHaveURL(/\/journal\/?$/);
    await expect(page.getByRole("heading", { name: "My Answer Journal", exact: true })).toBeVisible();
    await expect(savedList(page).getByRole("listitem"), "Newly saved question appears on first journal visit").toHaveCount(1);
    const revisitUrl = new URL(`${detailPath(id, question.id)}?from=journal&journalOffset=0`, page.url()).href;
    await entryRow(page, first).getByRole("link", { name: /^Review question / }).click();
    await expect(page, "Journal link opens the original attempt and version").toHaveURL(revisitUrl);
    await expect(page.getByRole("heading", { name: original.question_text, exact: true })).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await page.goBack();
    await expect(page, "Browser Back returns to the journal").toHaveURL(/\/journal\/?$/);
    await expect(savedList(page).getByRole("listitem"), "Saved question survives browser Back").toHaveCount(1);
    await page.goForward();
    await expect(page, "Browser Forward returns to the original review").toHaveURL(revisitUrl);
    await expect(page.getByRole("heading", { name: original.question_text, exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to journal", exact: true }).click();
    // A Next.js Link can finish the click before the destination has committed.
    // Reload only the journal, never the outgoing review page.
    await expect(page, "Back to journal navigation completes before reload").toHaveURL(/\/journal\/?$/);
    await expect(savedList(page).getByRole("listitem"), "Saved question is present before refresh").toHaveCount(1);
    await page.reload();
    await expect(page).toHaveURL(/\/journal\/?$/);
    await expect(savedList(page).getByRole("listitem"), "Saved question survives reload").toHaveCount(1);
    await logout(page);
    headers = await login(page, fixture);
    await openJournal(page);
    expect((await readJournal(page, headers)).items).toEqual([first]);
    await expect(savedList(page).getByRole("listitem"), "Saved question is visible after fresh sign-in").toHaveCount(1);
    const row = entryRow(page, first);
    const trigger = row.getByRole("button", { name: /^Remove question / });
    await trigger.click();
    const confirmation = row.getByRole("region", { name: "Confirm removal" });
    await expect(confirmation.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
    await confirmation.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
    await expect(trigger).toBeFocused();
    expect((await readJournal(page, headers)).total).toBe(1);
    await trigger.press("Enter");
    await confirmation.getByRole("button", { name: "Remove saved question", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No saved questions yet" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "My Answer Journal", exact: true })).toBeFocused();
    expect((await readJournal(page, headers)).total).toBe(0);
    expect(snapshot(id)).toEqual(before);
    expect(await review(page, headers, id, question.id)).toEqual(original);
    expect(examWrites).toEqual([]);
  });

  test("concurrent saves are idempotent and the same version in separate retakes stays separate", async ({ page }) => {
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const first = await completeSimple(page, fixture, headers, true);
    const second = await completeSimple(page, fixture, headers, false);
    const version = first.questions[0].id;
    const before = [snapshot(first.attempt_id), snapshot(second.attempt_id)];
    const states = await Promise.all(Array.from({ length: 5 }, () => save(page, headers, first.attempt_id, version)));
    for (const state of states) expect(state).toEqual(states[0]);
    const secondState = await save(page, headers, second.attempt_id, version);
    expect(secondState.entry_id).not.toBe(states[0].entry_id);
    const payload = await readJournal(page, headers);
    expect(payload.total).toBe(2);
    expect(payload.items.map((item) => item.attempt_id)).toEqual([second.attempt_id, first.attempt_id]);
    await openJournal(page);
    for (const entry of payload.items) {
      const row = entryRow(page, entry);
      await expect(row.getByText(entry.attempt_id === first.attempt_id ? "Correct" : "Incorrect", { exact: true })).toBeVisible();
      await expect(row.getByText("Original attempt", { exact: true })).toBeVisible();
      await expect(row.locator(`time[datetime="${entry.submitted_at}"]`)).toBeVisible();
      const shortId = entry.attempt_id.slice(0, 8);
      await expect(row).not.toContainText(shortId);
      await expect(row.locator(`[title*="${shortId}"]`)).toHaveCount(0);
      await expect(row.getByRole("link", { name: /^Review question / })).not.toHaveAccessibleName(new RegExp(shortId));
      const expectedUrl = new URL(`${detailPath(entry.attempt_id, entry.question_version_id)}?from=journal&journalOffset=0`, page.url()).href;
      await entryRow(page, entry).getByRole("link", { name: /^Review question / }).click();
      await expect(page).toHaveURL(expectedUrl);
      // Scope to the read-only review's question header. The previous journal
      // route can retain hidden Correct/Incorrect badges during navigation.
      const reviewHeader = page.locator("header").filter({
        has: page.getByRole("heading", { name: `Question ${entry.position} of ${entry.question_count}`, exact: true }),
      });
      await expect(reviewHeader.getByText(entry.attempt_id === first.attempt_id ? "Correct" : "Incorrect", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Back to journal", exact: true }).click();
      await expect(page).toHaveURL(/\/journal\/?$/);
      await expect(savedList(page).getByRole("listitem")).toHaveCount(2);
    }
    await page.goto(detailPath(first.attempt_id, version));
    await saveControls(page).getByRole("button", { name: "Remove saved question", exact: true }).click();
    await expect(saveControls(page).getByRole("button", { name: "Save question", exact: true })).toBeEnabled();
    expect((await readJournal(page, headers)).items.map((item) => item.id)).toEqual([secondState.entry_id]);
    // Removing an already absent own bookmark by its canonical pair is safe.
    expect((await page.request.delete(savePath(first.attempt_id, version), { headers })).status()).toBe(204);
    expect([snapshot(first.attempt_id), snapshot(second.attempt_id)]).toEqual(before);
  });

  test("owner isolation applies to every journal route and historical review, not just the UI", async ({ page, browser, baseURL }) => {
    const fixture = simpleFixture();
    const owner = await login(page, fixture);
    const attempt = await completeSimple(page, fixture, owner);
    const version = attempt.questions[0].id;
    const state = await save(page, owner, attempt.attempt_id, version);
    const before = snapshot(attempt.attempt_id);
    const secondFixture = simpleFixture();
    const context = await browser.newContext({ baseURL });
    try {
      const stranger = await context.newPage();
      const headers = await login(stranger, secondFixture);
      expect((await readJournal(stranger, headers)).total).toBe(0);
      const forged = await json<{ total: number }>(stranger.request, `${journalApi}?learner_id=${fixture.email}&user_id=${randomUUID()}`, headers);
      expect(forged.total).toBe(0);
      for (const method of ["GET", "PUT", "DELETE"]) {
        const foreign = await stranger.request.fetch(savePath(attempt.attempt_id, version), { headers, method });
        const unknown = await stranger.request.fetch(savePath(randomUUID(), version), { headers, method });
        expect(foreign.status()).toBe(404);
        expect(await foreign.json()).toEqual(await unknown.json());
        expect(foreign.headers()["cache-control"]).toContain("no-store");
      }
      for (const [method, suffix] of [["GET", "/review"], ["DELETE", ""]]) {
        const foreign = await stranger.request.fetch(`${journalApi}/${state.entry_id}${suffix}`, { headers, method });
        const unknown = await stranger.request.fetch(`${journalApi}/${randomUUID()}${suffix}`, { headers, method });
        expect(foreign.status()).toBe(404);
        expect(await foreign.json()).toEqual(await unknown.json());
      }
      const direct = await stranger.request.get(`/api/v1${detailPath(attempt.attempt_id, version)}`, { headers });
      expect(direct.status()).toBe(404);
      await stranger.goto(`${detailPath(attempt.attempt_id, version)}?from=journal`);
      await expect(stranger.locator("main").getByRole("alert")).toHaveText("This question review is unavailable.");
      await expect(stranger.getByRole("region", { name: "Save this question" })).toHaveCount(0);
      await expect(stranger.getByRole("heading", { name: attempt.questions[0].question_text, exact: true })).toHaveCount(0);
      // Logged-out calls and malformed identifiers never reach an owned record.
      expect((await stranger.request.get(journalApi)).status()).toBe(401);
      expect((await stranger.request.put(savePath(attempt.attempt_id, version))).status()).toBe(401);
      expect((await stranger.request.get(`${journalApi}/not-a-uuid/review`, { headers })).status()).toBe(422);
      expect((await stranger.request.get(`${journalApi}?limit=101`, { headers })).status()).toBe(422);
    } finally { await context.close(); }
    expect((await readJournal(page, owner)).items.map((item) => item.id)).toEqual([state.entry_id]);
    expect(snapshot(attempt.attempt_id)).toEqual(before);
    // Same browser, new account: previous private content must disappear.
    await openJournal(page);
    await logout(page);
    await login(page, secondFixture);
    await openJournal(page);
    await expect(page.getByRole("heading", { name: "No saved questions yet" })).toBeVisible();
  });

  for (const mode of ["immediate", "deferred"]) {
    test(`${mode}: active flags never save questions or unlock completed-review feedback`, async ({ page }) => {
      const fixture = mixedFixture(mode);
      const headers = await login(page, fixture);
      const attempt = await createAttempt(page, fixture, headers);
      const question = attempt.questions.find((item) => item.id === fixture.versions.single_correct)!;
      expect(question).toBeTruthy();
      await json(page.request, `/api/v1/exams/${attempt.attempt_id}/questions/${question.id}/flag`, headers, "PUT", { flagged_for_review: true });
      await submitAnswer(page, attempt.attempt_id, question, headers, [1]);
      const before = snapshot(attempt.attempt_id);
      for (const method of ["GET", "PUT", "DELETE"]) {
        const response = await page.request.fetch(savePath(attempt.attempt_id, question.id), { headers, method });
        expect(response.status()).toBe(409);
        const body = await response.text();
        expect(body).not.toContain("correct_option_ids");
        expect(body).not.toContain("Original explanation");
        expect(body).not.toContain("JHEP72-PRIVATE-WRITTEN-KEY");
      }
      expect((await readJournal(page, headers)).total).toBe(0);
      await page.goto(detailPath(attempt.attempt_id, question.id));
      await expect(page.locator("main").getByRole("alert")).toHaveText("This question cannot be reviewed. Make sure the exam is completed.");
      await expect(saveControls(page)).toHaveCount(0);
      expect(snapshot(attempt.attempt_id)).toEqual(before);
      await finalize(page, attempt.attempt_id, headers);
      expect((await readJournal(page, headers)).total).toBe(0);
      const completed = snapshot(attempt.attempt_id);
      await save(page, headers, attempt.attempt_id, question.id);
      expect(snapshot(attempt.attempt_id)).toEqual(completed);
      const retake = await createAttempt(page, fixture, headers);
      expect(retake.questions.find((item) => item.id === question.id)?.flagged_for_review).toBe(false);
    });
  }

  test("original versions, written answers, saved dates and source names survive replacement and grading", async ({ page }) => {
    const fixture = mixedFixture();
    const headers = await login(page, fixture);
    const attempt = await completeMixed(page, fixture, headers);
    for (const question of attempt.questions) await save(page, headers, attempt.attempt_id, question.id);
    const before = await readJournal(page, headers);
    expect(before.items.map((item) => item.status)).toEqual(expect.arrayContaining(["correct", "incorrect", "unanswered", "pending_manual_grading"]));
    const original = await review(page, headers, attempt.attempt_id, fixture.versions.single_correct);
    const written = await review(page, headers, attempt.attempt_id, fixture.versions.written);
    expect(written.submitted_response?.text_response).toBe(privateAnswer);
    await openJournal(page);
    await expect(savedList(page).getByRole("listitem")).toHaveCount(6);
    await expect(savedList(page).getByText(privateAnswer, { exact: true })).toHaveCount(0);
    const replacement = localCommand<{ replacement_id: string }>("scripts.seed_question_review_e2e", "--attempt-id", attempt.attempt_id, "--replace-version", fixture.versions.single_correct);
    localCommand("scripts.seed_exam_history_e2e", "--grade-attempt", attempt.attempt_id, "--written-version", fixture.versions.written);
    const after = await readJournal(page, headers);
    expect(after.items.map(({ status: _status, ...entry }) => entry)).toEqual(before.items.map(({ status: _status, ...entry }) => entry));
    expect(after.items.find((entry) => entry.question_version_id === fixture.versions.written)?.status).toBe("manually_graded");
    expect(await review(page, headers, attempt.attempt_id, fixture.versions.single_correct)).toEqual(original);
    const graded = await review(page, headers, attempt.attempt_id, fixture.versions.written);
    expect(graded.submitted_response).toEqual(written.submitted_response);
    expect(graded.grading?.feedback).toBe("JHEP-199 recorded grade");
    expect((await page.request.get(`/api/v1${detailPath(attempt.attempt_id, replacement.replacement_id)}`, { headers })).status()).toBe(404);
    await page.getByRole("button", { name: "Refresh journal", exact: true }).click();
    const writtenEntry = after.items.find((entry) => entry.question_version_id === fixture.versions.written)!;
    await expect(entryRow(page, writtenEntry).getByText("Manually graded", { exact: true })).toBeVisible();
    await entryRow(page, writtenEntry).getByRole("link", { name: /^Review question / }).click();
    await expect(page.getByText(privateAnswer, { exact: true })).toBeVisible();
    await expect(page.getByText("JHEP-199 recorded grade", { exact: true })).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(0);
    const stored = after.items.find((entry) => entry.question_version_id === fixture.versions.single_correct)!;
    expect(await json(page.request, `${journalApi}/${stored.id}/review`, headers)).toEqual(original);
  });

  test("real pagination preserves the return page and recovers when its last item is removed", async ({ page }) => {
    const fixture = simpleFixture("deferred"); // Forty fresh eligible questions, no shared demo data.
    const headers = await login(page, fixture);
    const attempt = await createAttempt(page, fixture, headers);
    await finalize(page, attempt.attempt_id, headers);
    const before = snapshot(attempt.attempt_id);
    for (const question of attempt.questions.slice(0, 21)) await save(page, headers, attempt.attempt_id, question.id);
    const first = await readJournal(page, headers);
    const second = await readJournal(page, headers, 20);
    expect(first.items).toHaveLength(20);
    expect(second.items).toHaveLength(1);
    await openJournal(page);
    await expect(savedList(page).getByRole("listitem")).toHaveCount(20);
    await page.getByRole("button", { name: "Next page", exact: true }).click();
    await expect(page.getByText("Page 2 of 2", { exact: true })).toBeVisible();
    const entry = second.items[0];
    await entryRow(page, entry).getByRole("link", { name: /^Review question / }).click();
    await expect(page.getByRole("link", { name: "Back to journal", exact: true })).toHaveAttribute("href", "/journal?offset=20");
    const neighbor = page.getByRole("navigation", { name: "Review question navigation" })
      .getByRole("link", { name: /^(Next|Previous) question$/ }).first();
    await neighbor.click();
    await expect(page.getByRole("link", { name: "Back to journal", exact: true })).toHaveAttribute("href", "/journal?offset=20");
    await page.getByRole("link", { name: "Back to journal", exact: true }).click();
    await expect(page).toHaveURL(/\/journal\?offset=20$/);
    await expect(savedList(page).getByRole("listitem")).toHaveCount(1);
    const row = entryRow(page, entry);
    await row.getByRole("button", { name: /^Remove question / }).click();
    await row.getByRole("button", { name: "Remove saved question", exact: true }).click();
    await expect(page.getByText("Page 1 of 1", { exact: true })).toBeVisible();
    await expect(savedList(page).getByRole("listitem")).toHaveCount(20);
    await expect(page.getByRole("button", { name: "Next page", exact: true })).toBeDisabled();
    expect(snapshot(attempt.attempt_id)).toEqual(before);
  });

  test("list and removal failures are recoverable without hiding an unsaved deletion", async ({ page }) => {
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const attempt = await completeSimple(page, fixture, headers);
    const state = await save(page, headers, attempt.attempt_id, attempt.questions[0].id);
    const listUrl = (url: URL) => url.pathname === journalApi;
    // Deliberate failure injection only; successful reads and mutations remain real.
    await page.route(listUrl, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "PRIVATE SERVER ERROR" }) }), { times: 1 });
    await page.goto("/journal");
    // The Next.js route announcer is also role=alert, but is not an app error.
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Unable to load");
    await expect(page.getByText("PRIVATE SERVER ERROR", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Retry loading journal", exact: true }).click();
    await expect(savedList(page).getByRole("listitem")).toHaveCount(1);
    await page.route((url) => url.pathname === `${journalApi}/${state.entry_id}`, (route) => route.fulfill({ status: 503, body: "" }), { times: 1 });
    const row = savedList(page).getByRole("listitem");
    await row.getByRole("button", { name: /^Remove question / }).click();
    await row.getByRole("button", { name: "Remove saved question", exact: true }).click();
    await expect(row.getByRole("alert")).toContainText("We could not confirm removal");
    expect((await readJournal(page, headers)).total).toBe(1);
    await row.getByRole("button", { name: "Remove saved question", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No saved questions yet" })).toBeVisible();
    expect((await readJournal(page, headers)).total).toBe(0);
  });

  test("a double click and a lost successful save response reconcile without duplicate writes", async ({ page }) => {
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const attempt = await completeSimple(page, fixture, headers);
    const version = attempt.questions[0].id;
    const before = snapshot(attempt.attempt_id);
    await page.goto(detailPath(attempt.attempt_id, version));
    const control = saveControls(page);
    await expect(control.getByRole("button", { name: "Save question", exact: true })).toBeEnabled();
    let committed = false;
    const release = gate();
    let writes = 0;
    await page.route((url) => url.pathname === savePath(attempt.attempt_id, version), async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      writes += 1;
      const response = await route.fetch(); // Real database commit; only delivery is interrupted.
      expect(response.status()).toBe(200);
      committed = true;
      await release.promise;
      await route.abort("failed");
    });
    try {
      await control.getByRole("button", { name: "Save question", exact: true }).dblclick();
      await expect.poll(() => committed).toBe(true);
      await expect(control.getByRole("button", { name: "Saving...", exact: true })).toBeDisabled();
      expect((await readJournal(page, headers)).total).toBe(1);
    } finally { release.resolve(); }
    await expect(control.getByRole("alert")).toContainText("We could not confirm the change");
    await control.getByRole("button", { name: "Check saved status", exact: true }).click();
    await expect(control.getByRole("button", { name: "Remove saved question", exact: true })).toBeEnabled();
    expect(writes).toBe(1);
    expect((await readJournal(page, headers)).total).toBe(1);
    expect(snapshot(attempt.attempt_id)).toEqual(before);
  });

  test("another tab removing an entry leaves a safe stale-card removal and unchanged review", async ({ page, context }) => {
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const attempt = await completeSimple(page, fixture, headers);
    const version = attempt.questions[0].id;
    const state = await save(page, headers, attempt.attempt_id, version);
    const original = await review(page, headers, attempt.attempt_id, version);
    await openJournal(page);
    await expect(savedList(page).getByRole("listitem")).toHaveCount(1);
    const otherTab = await context.newPage();
    try { await removeEntry(otherTab, headers, state.entry_id); }
    finally { await otherTab.close(); }
    const row = savedList(page).getByRole("listitem");
    await row.getByRole("button", { name: /^Remove question / }).click();
    await row.getByRole("button", { name: "Remove saved question", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No saved questions yet" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("alert"), "No application alert after stale-card removal").toHaveCount(0);
    expect(await review(page, headers, attempt.attempt_id, version)).toEqual(original);
  });

  test("long titles, Unicode, narrow layouts and keyboard return paths stay usable", async ({ page }, testInfo) => {
    const fixture = mixedFixture();
    const headers = await login(page, fixture);
    const attempt = await completeMixed(page, fixture, headers);
    await save(page, headers, attempt.attempt_id, fixture.versions.multi_partial);
    await openJournal(page);
    await expect(savedList(page).getByRole("listitem")).toHaveCount(1);
    for (const width of [320, 375, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNoOverflow(page);
      const row = savedList(page).getByRole("listitem");
      await expectTouchTarget(row.getByRole("link", { name: /^Review question / }));
      await expectTouchTarget(row.getByRole("button", { name: /^Remove question / }));
      await expectTouchTarget(page.getByRole("button", { name: "Refresh journal", exact: true }));
    }
    await page.setViewportSize({ width: 320, height: 900 });
    await page.screenshot({ path: testInfo.outputPath("journal-320px.png"), fullPage: true });
    const link = savedList(page).getByRole("link", { name: /^Review question / });
    await link.focus();
    await expect(link).toBeFocused();
    await link.press("Enter");
    await expect(page.getByRole("heading", { name: /JHEP-72 fixture multi_partial:/ })).toBeVisible();
    await expectNoOverflow(page);
    await expectTouchTarget(saveControls(page).getByRole("button", { name: "Remove saved question", exact: true }));
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    const back = page.getByRole("link", { name: "Back to journal", exact: true });
    await back.focus();
    await back.press("Enter");
    await expect(savedList(page).getByRole("listitem")).toHaveCount(1);
  });

  test("invalid browser credentials clear private journal content", async ({ page }) => {
    const fixture = simpleFixture();
    const headers = await login(page, fixture);
    const attempt = await completeSimple(page, fixture, headers);
    await save(page, headers, attempt.attempt_id, attempt.questions[0].id);
    await openJournal(page);
    await expect(savedList(page).getByRole("listitem")).toHaveCount(1);
    // An invalid credential must be rejected by the real auth layer, not a 401 mock.
    await page.evaluate(() => sessionStorage.setItem("jhep_auth_token", "invalid-expired-session"));
    await page.reload();
    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    await expect(savedList(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("jhep_auth_token"))).toBeNull();
    const state = await json<SavedQuestionState>(page.request, savePath(attempt.attempt_id, attempt.questions[0].id), headers);
    expect(state.saved).toBe(true);
  });
});
