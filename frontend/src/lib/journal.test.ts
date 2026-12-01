import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "@/shared/api/api-client";
import { formatJournalDate, getJournal, getSavedQuestionState, journalError, journalReturnHref, journalReviewHref, parseJournalOffset, parseSavedQuestionPage, parseSavedQuestionState, removeJournalEntry, removeJournalQuestion, saveJournalQuestion } from "./journal";
import { journalAttemptId, journalEntry, journalEntryId, journalOtherId, journalPage, journalVersionId, savedState, unsavedState } from "./journal.fixture";

vi.mock("@/shared/api/api-client", async (importOriginal) => ({ ...await importOriginal<typeof import("@/shared/api/api-client")>(), apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);
beforeEach(() => { vi.resetAllMocks(); });

describe("journal contracts and safe navigation", () => {
  it("parses saved and unsaved states without exposing extra data", () => {
    expect(parseSavedQuestionState({ ...savedState, answer_key: "secret" })).toEqual(savedState);
    expect(parseSavedQuestionState(unsavedState)).toEqual(unsavedState);
  });
  it.each([null, {}, { saved: false }, { ...savedState, saved_at: null }, { ...savedState, entry_id: "bad" },
    { ...savedState, saved_at: "bad" }, { ...savedState, saved_at: "2026-11-28" }, { ...unsavedState, entry_id: journalEntryId }, { ...savedState, saved: "true" }])("rejects invalid bookmark state %#", (value) => {
    expect(() => parseSavedQuestionState(value)).toThrow();
  });
  it("keeps original preview, attempt and version, stripping answer data", () => {
    const parsed = parseSavedQuestionPage({ ...journalPage, items: [{ ...journalEntry, explanation: "secret", submitted_response: "secret" }] }, 0);
    expect(parsed).toEqual(journalPage);
    expect(JSON.stringify(parsed)).not.toContain("secret");
  });
  it.each(["correct", "incorrect", "unanswered", "pending_manual_grading", "manually_graded", "unavailable"])("preserves persisted status %s", (status) => {
    expect(parseSavedQuestionPage({ ...journalPage, items: [{ ...journalEntry, status }] }, 0).items[0].status).toBe(status);
  });
  it.each(["multiple_choice", "short_answer", "essay"])("supports %s without inventing an answer key", (questionType) => {
    expect(parseSavedQuestionPage({ ...journalPage, items: [{ ...journalEntry, question_type: questionType }] }, 0).items[0].question_type).toBe(questionType);
  });
  it.each([
    { id: "invalid" }, { attempt_id: "invalid" }, { question_version_id: "invalid" }, { position: 0 },
    { position: 3 }, { question_count: -1 }, { preview: " " }, { source_exam_name: null },
    { certification_name: "" }, { status: "new-score" }, { question_type: "flashcard" },
    { saved_at: "today" }, { submitted_at: "yesterday" },
  ])("rejects malformed entry %#", (change) => {
    expect(() => parseSavedQuestionPage({ ...journalPage, items: [{ ...journalEntry, ...change }] }, 0)).toThrow();
  });
  it("accepts missing historical completion date and empty out-of-range pages", () => {
    expect(parseSavedQuestionPage({ ...journalPage, items: [{ ...journalEntry, submitted_at: null }] }, 0).items[0].submitted_at).toBeNull();
    expect(parseSavedQuestionPage({ items: [], total: 1, limit: 20, offset: 20 }, 20).items).toEqual([]);
  });
  it.each([{ total: -1 }, { total: 0 }, { limit: 19 }, { offset: 20 }, { items: null }, { total: 1.5 }])("rejects malformed pagination %#", (change) => {
    expect(() => parseSavedQuestionPage({ ...journalPage, ...change }, 0)).toThrow();
  });
  it("rejects duplicate IDs and duplicate attempt/version pairs but permits retakes", () => {
    expect(() => parseSavedQuestionPage({ ...journalPage, total: 2, items: [journalEntry, journalEntry] }, 0)).toThrow();
    expect(() => parseSavedQuestionPage({ ...journalPage, total: 2, items: [journalEntry, { ...journalEntry, id: journalOtherId }] }, 0)).toThrow();
    expect(parseSavedQuestionPage({ ...journalPage, total: 2, items: [journalEntry, { ...journalEntry, id: journalOtherId, attempt_id: journalOtherId }] }, 0).items).toHaveLength(2);
  });
  it.each([null, "", "-20", "21", "20junk", "2e1", "Infinity", "1.5", "1000020", "https://evil.test", "9007199254740993"])("bounds untrusted page parameter %s", (value) => {
    expect(parseJournalOffset(value)).toBe(0);
  });
  it("builds only local return URLs and preserves journal pagination", () => {
    expect(parseJournalOffset("20")).toBe(20);
    expect(journalReturnHref(20)).toBe("/journal?offset=20");
    expect(journalReturnHref(-20)).toBe("/journal");
    expect(journalReviewHref(journalEntry, 20)).toBe(`/exams/${journalAttemptId}/review/questions/${journalVersionId}?from=journal&journalOffset=20`);
  });
  it("formats missing or invalid dates without misleading current timestamps", () => {
    expect(formatJournalDate(null)).toBe("Date unavailable");
    expect(formatJournalDate("bad")).toBe("Date unavailable");
    expect(formatJournalDate(journalEntry.saved_at)).not.toBe("Date unavailable");
  });
  it.each([401, 403, 404, 409, 422])("does not disclose raw HTTP %s details", (code) => {
    const result = journalError(new ApiError(code, "PRIVATE ANSWER"));
    expect(result.message).not.toContain("PRIVATE");
    expect(result.retryable).toBe(false);
  });
  it("explains uncertain writes instead of claiming they failed or succeeded", () => {
    expect(journalError(new Error("offline"), true)).toEqual({ message: "We could not confirm the change. Check the saved status before trying again.", retryable: true });
  });
});

describe("journal API helpers", () => {
  it("lists through the authenticated same-origin client and carries abort signal", async () => {
    const controller = new AbortController();
    request.mockResolvedValue({ ...journalPage, offset: 20 });
    await getJournal("token", 20, controller.signal);
    expect(request).toHaveBeenCalledWith("/journal?limit=20&offset=20", "token", { method: "GET", signal: controller.signal });
  });
  it("reads state, saves idempotently with PUT, and removes the exact attempt/version", async () => {
    const controller = new AbortController();
    request.mockResolvedValueOnce(unsavedState).mockResolvedValueOnce(savedState).mockResolvedValueOnce(undefined);
    expect(await getSavedQuestionState(journalAttemptId, journalVersionId, "token", controller.signal)).toEqual(unsavedState);
    expect(await saveJournalQuestion(journalAttemptId, journalVersionId, "token", controller.signal)).toEqual(savedState);
    await removeJournalQuestion(journalAttemptId, journalVersionId, "token", controller.signal);
    for (const [index, method] of ["GET", "PUT", "DELETE"].entries()) {
      expect(request).toHaveBeenNthCalledWith(index + 1, `/journal/attempts/${journalAttemptId}/questions/${journalVersionId}`, "token", { method, signal: controller.signal });
    }
    expect(request.mock.calls.some((call) => call[2]?.body)).toBe(false);
  });
  it("removes an entry without a caller-supplied learner identity", async () => {
    request.mockResolvedValue(undefined);
    await removeJournalEntry(journalEntryId, "token");
    expect(request).toHaveBeenCalledWith(`/journal/${journalEntryId}`, "token", { method: "DELETE", signal: undefined });
  });
  it("rejects an inconsistent successful save response", async () => {
    request.mockResolvedValue(unsavedState);
    await expect(saveJournalQuestion(journalAttemptId, journalVersionId, "token")).rejects.toThrow();
  });
  it("rejects invalid IDs/pagination before making requests", async () => {
    await expect(removeJournalEntry("bad", "token")).rejects.toThrow();
    await expect(getSavedQuestionState("bad", journalVersionId, "token")).rejects.toThrow();
    await expect(getJournal("token", -1)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it("preserves API errors for the authenticated UI", async () => {
    const error = new ApiError(401, "expired");
    request.mockRejectedValue(error);
    await expect(getJournal("token")).rejects.toBe(error);
  });
});
