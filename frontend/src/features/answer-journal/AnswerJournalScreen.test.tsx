import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AnswerJournalScreen from "./AnswerJournalScreen";
import { ApiError } from "@/shared/api/api-client";
import { formatJournalDate, getJournal, removeJournalEntry } from "@/lib/journal";
import { journalEntry, journalEntryId, journalOtherId, journalPage } from "@/lib/journal.fixture";
import type { SavedQuestionPage } from "@/types/journal.types";

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: () => ({ logout }) }));
vi.mock("@/lib/journal", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/journal")>(), getJournal: vi.fn(), removeJournalEntry: vi.fn() }));
const load = vi.mocked(getJournal);
const remove = vi.mocked(removeJournalEntry);
const emptyPage: SavedQuestionPage = { items: [], total: 0, offset: 0, limit: 20 };
const show = (token = "token", offset = 0) => <AnswerJournalScreen accessToken={token} initialOffset={offset} />;
const card = () => screen.getByRole("article", { name: journalEntry.preview });
async function confirmRemoval() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Remove question 1 from journal" }));
  await user.click(screen.getByRole("button", { name: "Remove saved question" }));
}
beforeEach(() => { vi.resetAllMocks(); load.mockResolvedValue(journalPage); remove.mockResolvedValue(undefined); });
afterEach(cleanup);

describe("AnswerJournalScreen", () => {
  it("loads previews with distinct review/removal actions and original attempt context", async () => {
    render(show());
    expect(screen.getByText("Loading your saved questions...")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh journal" })).toBeDisabled();
    await screen.findByRole("list", { name: "Saved questions" });
    const entry = within(card());
    expect(entry.getByText(journalEntry.source_exam_name)).toBeTruthy();
    expect(entry.getByText("Original attempt")).toBeTruthy();
    expect(entry.getByText(formatJournalDate(journalEntry.submitted_at))).toHaveAttribute("datetime", journalEntry.submitted_at);
    expect(card()).not.toHaveTextContent(journalEntry.attempt_id.slice(0, 8));
    expect(card().querySelector(`[title*="${journalEntry.attempt_id.slice(0, 8)}"]`)).toBeNull();
    expect(entry.getByRole("link")).toHaveAccessibleName(`Review question ${journalEntry.position} from ${journalEntry.source_exam_name}, completed ${formatJournalDate(journalEntry.submitted_at)}`);
    expect(entry.getByRole("link").getAttribute("href")).toContain(`/exams/${journalEntry.attempt_id}/review/questions/`);
    expect(entry.getByText("Incorrect")).toBeTruthy();
    expect(entry.getByRole("link").getAttribute("href")).toContain(`${journalEntry.question_version_id}?from=journal&journalOffset=0`);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(remove).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("explains how to start instead of showing a dead end", async () => {
    load.mockResolvedValue(emptyPage); render(show());
    await screen.findByRole("heading", { name: "No saved questions yet" });
    expect(screen.getByRole("link", { name: "Review completed exams" })).toHaveAttribute("href", "/history");
    expect(screen.queryByRole("navigation", { name: "Journal pages" })).toBeNull();
  });
  it("keeps separate retakes and written-answer grading statuses", async () => {
    load.mockResolvedValue({ ...journalPage, total: 2, items: [journalEntry, { ...journalEntry, id: journalOtherId, attempt_id: journalOtherId, submitted_at: "2026-11-28T12:00:00+00:00", preview: "Written response from another attempt", question_type: "essay", status: "pending_manual_grading" }] });
    render(show()); await screen.findByText("Written response from another attempt");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    const articles = screen.getAllByRole("article");
    for (const [index, attemptId] of [journalEntry.attempt_id, journalOtherId].entries()) {
      const article = articles[index];
      const link = within(article).getByRole("link");
      expect(article).not.toHaveTextContent(attemptId.slice(0, 8));
      expect(article.querySelector(`[title*="${attemptId.slice(0, 8)}"]`)).toBeNull();
      expect(link).not.toHaveAccessibleName(new RegExp(attemptId.slice(0, 8)));
      expect(link.getAttribute("href")).toContain(`/exams/${attemptId}/review/questions/`);
    }
    expect(within(articles[0]).getByRole("link").getAttribute("aria-label")).not.toBe(within(articles[1]).getByRole("link").getAttribute("aria-label"));
    expect(screen.getByText("Pending Grading")).toBeTruthy();
  });
  it("requires confirmation, puts focus on Cancel, and restores it without removing", async () => {
    render(show()); const user = userEvent.setup();
    const trigger = await screen.findByRole("button", { name: "Remove question 1 from journal" });
    await user.click(trigger);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    expect(remove).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("region", { name: "Confirm removal" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(remove).not.toHaveBeenCalled();
  });
  it("removes only the selected entry and announces success with stable focus", async () => {
    load.mockResolvedValueOnce(journalPage).mockResolvedValueOnce(emptyPage);
    render(show()); await confirmRemoval();
    await screen.findByRole("heading", { name: "No saved questions yet" });
    expect(remove).toHaveBeenCalledWith(journalEntryId, "token", expect.any(AbortSignal));
    expect(screen.getByRole("status").textContent).toContain("Your exam and score are unchanged");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "My Answer Journal" }));
  });
  it("keeps the item on an unconfirmed removal and permits a safe retry", async () => {
    remove.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(undefined);
    load.mockResolvedValueOnce(journalPage).mockResolvedValueOnce(emptyPage);
    render(show()); await confirmRemoval();
    await screen.findByRole("alert");
    expect(card()).toBeTruthy();
    expect(screen.queryByText(/^Question 1 removed/)).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Remove saved question" }));
    await screen.findByRole("heading", { name: "No saved questions yet" });
    expect(remove).toHaveBeenCalledTimes(2);
  });
  it("handles another tab already having removed the entry", async () => {
    remove.mockRejectedValue(new ApiError(404, "not found"));
    load.mockResolvedValueOnce(journalPage).mockResolvedValueOnce(emptyPage);
    render(show()); await confirmRemoval();
    await screen.findByRole("heading", { name: "No saved questions yet" });
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("locks repeat removal and page changes while the request is pending", async () => {
    let resolve!: () => void;
    remove.mockImplementation(() => new Promise<void>((done) => { resolve = done; }));
    load.mockResolvedValueOnce(journalPage).mockResolvedValueOnce(emptyPage);
    render(show()); const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Remove question 1 from journal" }));
    await user.dblClick(screen.getByRole("button", { name: "Remove saved question" }));
    expect(remove).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Refresh journal" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Removing..." })).toBeDisabled();
    await act(async () => resolve());
  });
  it("retries a list failure without disclosing server details", async () => {
    load.mockRejectedValueOnce(new Error("PRIVATE")).mockResolvedValueOnce(journalPage);
    render(show()); await userEvent.setup().click(await screen.findByRole("button", { name: "Retry loading journal" }));
    await screen.findByRole("list", { name: "Saved questions" });
    expect(screen.queryByText("PRIVATE")).toBeNull();
  });
  it("refreshes grading status without changing saved questions", async () => {
    load.mockResolvedValueOnce(journalPage).mockResolvedValueOnce({ ...journalPage, items: [{ ...journalEntry, status: "manually_graded" }] });
    render(show()); await screen.findByText("Incorrect");
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh journal" }));
    await screen.findByText("Manually graded"); expect(remove).not.toHaveBeenCalled();
  });
  it("uses server pagination and preserves the return page in review links", async () => {
    const items = Array.from({ length: 20 }, (_, index) => ({ ...journalEntry, id: `55555555-5555-4555-8555-${String(index).padStart(12, "0")}`, preview: `Question preview ${index}` }));
    load.mockResolvedValueOnce({ ...journalPage, items, total: 21 }).mockResolvedValueOnce({ ...journalPage, offset: 20, total: 21 });
    render(show()); await screen.findByText("Question preview 0");
    await userEvent.setup().click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText("Page 2 of 2");
    expect(load).toHaveBeenLastCalledWith("token", 20, expect.any(AbortSignal));
    expect(within(card()).getByRole("link").getAttribute("href")).toContain("journalOffset=20");
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
  it("recovers when the last page disappears after a removal", async () => {
    load.mockResolvedValueOnce({ ...journalPage, offset: 20, total: 21 })
      .mockResolvedValueOnce({ items: [], total: 20, offset: 20, limit: 20 })
      .mockResolvedValueOnce(journalPage);
    render(show("token", 20)); await confirmRemoval();
    await waitFor(() => expect(load).toHaveBeenCalledTimes(3));
    expect(load).toHaveBeenLastCalledWith("token", 0, expect.any(AbortSignal));
    await screen.findByText("Page 1 of 1");
  });
  it("hides the old account's entries immediately and ignores an old 401", async () => {
    let reject!: (error: unknown) => void;
    load.mockResolvedValueOnce(journalPage).mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; })).mockResolvedValueOnce(emptyPage);
    const view = render(show()); await screen.findByRole("list", { name: "Saved questions" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh journal" }));
    view.rerender(show("other-token"));
    expect(screen.queryByRole("article")).toBeNull();
    await screen.findByRole("heading", { name: "No saved questions yet" });
    await act(async () => reject(new ApiError(401, "old session")));
    expect(logout).not.toHaveBeenCalled();
  });
  it("handles a concurrent list/count change without displaying an invalid range", async () => {
    load.mockResolvedValue({ ...journalPage, items: [], total: 1 });
    render(show());
    await screen.findByRole("button", { name: "Retry loading journal" });
    expect(screen.getByRole("alert")).toHaveTextContent("Your journal changed while loading");
    expect(screen.queryByRole("list", { name: "Saved questions" })).toBeNull();
  });
  it("clears an expired current session", async () => {
    load.mockRejectedValue(new ApiError(401, "expired")); render(show());
    await waitFor(() => expect(logout).toHaveBeenCalledOnce());
    expect(screen.queryByRole("article")).toBeNull();
  });
  it("aborts pending removal on unmount", async () => {
    let resolve!: () => void;
    remove.mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
    const view = render(show()); await confirmRemoval();
    view.unmount(); expect(remove.mock.calls[0][2]?.aborted).toBe(true);
    await act(async () => resolve());
    expect(load).toHaveBeenCalledOnce();
  });
});
