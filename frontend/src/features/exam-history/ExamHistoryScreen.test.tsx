import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ExamHistoryScreen from "./ExamHistoryScreen";
import { ApiError } from "@/shared/api/api-client";
import { getExamHistory } from "@/lib/exam-history";
import { history, newest, earlier, pending, legacy, unavailable } from "@/lib/exam-history.fixture";
import type { ExamHistory } from "@/types/exam-history.types";

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: () => ({ logout }) }));
vi.mock("@/lib/exam-history", () => ({ getExamHistory: vi.fn() }));
const load = vi.mocked(getExamHistory);
const listName = "Completed practice exam attempts";
const list = () => screen.getByRole("list", { name: listName });
const rows = () => within(list()).getAllByRole("listitem");
const back = () => screen.getByRole("link", { name: "Back to practice exams" });
const show = (token = "test-token") => render(<ExamHistoryScreen accessToken={token} />);

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("ExamHistoryScreen", () => {
  it("shows loading then separate chronological attempts, correct results links and dates", async () => {
    load.mockResolvedValueOnce(history);
    show();
    expect(screen.getByRole("status").textContent).toBe("Loading exam history...");
    expect(back().getAttribute("href")).toBe("/categories");
    await screen.findByRole("list", { name: listName });
    expect(rows()).toHaveLength(5);
    expect(screen.getByRole("status").textContent).toBe("5 attempts · Newest first");
    expect(within(rows()[0]).getByRole("heading", { name: newest.name! })).toBeTruthy();
    expect(within(rows()[0]).getByText("Completed attempt 2")).toBeTruthy();
    expect(within(rows()[2]).getByRole("heading", { name: earlier.name! })).toBeTruthy();
    expect(within(rows()[2]).getByText("Completed attempt 1")).toBeTruthy();
    rows().forEach((row, i) => {
      expect(within(row).getByRole("link", { name: /View results for/ }).getAttribute("href")).toBe(`/exams/${history.attempts[i].attempt_id}/results`);
      if (history.attempts[i].submitted_at) expect(row.querySelector("time")?.getAttribute("datetime")).toBe(history.attempts[i].submitted_at);
    });
    expect(within(rows()[0]).getByText("Passed")).toBeTruthy();
    expect(within(rows()[0]).getByText("86%")).toBeTruthy();
    expect(within(rows()[2]).getByText("Not passed")).toBeTruthy();
    expect(within(rows()[2]).getByText("55%")).toBeTruthy();
    expect(within(rows()[3]).getByRole("heading", { name: `${legacy.certification_name} — Practice exam` })).toBeTruthy();
    expect(within(rows()[4]).getByText("Completion date unavailable")).toBeTruthy();
  });

  it.each([
    { score: 33.3333, label: "33%", passed: false },
    { score: 16.6667, label: "17%", passed: false },
    { score: 69.9999, label: "70%", passed: false },
    { score: 70, label: "70%", passed: true },
    { score: 0, label: "0%", passed: false },
    { score: 100, label: "100%", passed: true },
  ])("displays $score as $label without recomputing the outcome ($passed)", async ({ score, label, passed }) => {
    const attempt = { ...newest, result_status: "finalized" as const, score_percent: score, passed };
    load.mockResolvedValueOnce({ attempts: [attempt] });
    show();
    await screen.findByRole("list", { name: listName });
    const row = within(rows()[0]);
    expect(row.getByText(label)).toBeTruthy();
    expect(row.getByText(passed ? "Passed" : "Not passed")).toBeTruthy();
    expect(row.queryByText(passed ? "Not passed" : "Passed")).toBeNull();
    expect(attempt.score_percent).toBe(score);
    expect(attempt.passed).toBe(passed);
  });

  it("never shows a final score or pass/fail label for pending or unassessed results", async () => {
    load.mockResolvedValueOnce({ attempts: [pending, legacy, unavailable] });
    show();
    await screen.findByRole("list", { name: listName });
    expect(within(rows()[0]).getByText("Pending grading")).toBeTruthy();
    expect(within(rows()[0]).getByText(/final score will appear/i)).toBeTruthy();
    expect(within(rows()[1]).getByText("Not assessed")).toBeTruthy();
    expect(within(rows()[2]).getByText("Result unavailable")).toBeTruthy();
    expect(within(list()).queryByText("Final score:")).toBeNull();
    expect(within(list()).queryByText(/^(Passed|Not passed)$/)).toBeNull();
    expect(within(list()).queryByText(/\d+%/)).toBeNull();
  });

  it("distinguishes different configured exams even with identical names", async () => {
    load.mockResolvedValueOnce({ attempts: [newest, { ...pending, name: newest.name }] });
    show();
    await screen.findByRole("list", { name: listName });
    expect(within(list()).getAllByText("Completed attempt 1")).toHaveLength(2);
    expect(within(list()).queryByText("Completed attempt 2")).toBeNull();
    expect(within(list()).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([`/exams/${newest.attempt_id}/results`, `/exams/${pending.attempt_id}/results`]);
  });

  it("offers a useful empty state and a clear route back to practice exams", async () => {
    load.mockResolvedValueOnce({ attempts: [] });
    show();
    expect(await screen.findByRole("heading", { name: "No completed exams yet" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: listName })).toBeNull();
    expect(screen.getByRole("link", { name: "Browse practice exams" }).getAttribute("href")).toBe("/categories");
  });

  it("recovers from a transient error without exposing private details", async () => {
    const user = userEvent.setup();
    load.mockRejectedValueOnce(new ApiError(503, "Sensitive DB detail")).mockResolvedValueOnce(history);
    show();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Sensitive DB detail")).toBeNull();
    expect(back()).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retry loading history" }));
    expect(await screen.findByRole("list", { name: listName })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls.every(([token]) => token === "test-token")).toBe(true);
    expect(load.mock.calls[0][1]?.aborted).toBe(true);
  });

  it.each([401, 403])("handles HTTP %i without exposing data or offering a futile retry", async (status) => {
    load.mockRejectedValueOnce(new ApiError(status, "Private error"));
    show();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("list", { name: listName })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry loading history" })).toBeNull();
    expect(screen.queryByText("Private error")).toBeNull();
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(status === 401 ? 1 : 0));
  });

  it("immediately hides previous account data when the token changes", async () => {
    load.mockResolvedValueOnce(history).mockImplementationOnce(() => new Promise(() => {}));
    const view = show();
    await screen.findByRole("list", { name: listName });
    view.rerender(<ExamHistoryScreen accessToken="another-token" />);
    expect(screen.queryByRole("list", { name: listName })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Loading exam history...");
    expect(load.mock.calls[0][1]?.aborted).toBe(true);
  });

  it("ignores late responses from previous sessions", async () => {
    let resolveOld!: (value: ExamHistory) => void;
    load.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    load.mockResolvedValueOnce({ attempts: [] });
    const view = show();
    view.rerender(<ExamHistoryScreen accessToken="another-token" />);
    await screen.findByRole("heading", { name: "No completed exams yet" });
    await act(async () => resolveOld(history));
    expect(screen.queryByRole("list", { name: listName })).toBeNull();
    expect(screen.getByRole("heading", { name: "No completed exams yet" })).toBeTruthy();
  });

  it("provides natural keyboard order and handles a long exam name", async () => {
    const user = userEvent.setup();
    const name = "Long exam title " + "X".repeat(240);
    load.mockResolvedValueOnce({ attempts: [{ ...newest, name }, earlier] });
    show();
    expect(await screen.findByRole("heading", { name })).toBeTruthy();
    const links = within(list()).getAllByRole("link");
    await user.tab();
    expect(document.activeElement).toBe(back());
    await user.tab();
    expect(document.activeElement).toBe(links[0]);
    await user.tab();
    expect(document.activeElement).toBe(links[1]);
  });

  it("aborts requests on unmount", () => {
    load.mockImplementationOnce(() => new Promise(() => {}));
    const view = show();
    const signal = load.mock.calls[0][1];
    expect(signal?.aborted).toBe(false);
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });
});
