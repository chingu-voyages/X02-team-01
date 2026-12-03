import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PendingManualResponse } from "@/types/exam-api.types";
import GradingQueueResults from "./GradingQueueResults";

const first: PendingManualResponse = { attempt_id: "a", question_version_id: "a", response_type: "short_answer", learner_name: "Sample learner", learner_email: null, question_preview: "Binary search", question_text: "Binary search needs sorted input", exam_name: "Showcase", certification_name: "CS-100", submitted_at: "2026-11-26T10:00:00Z", max_points: 3, ai_feedback_state: "ready", ai_suggested_score: 0 };
const second: PendingManualResponse = { ...first, attempt_id: "b", question_version_id: "b", question_preview: "Queue operations", question_text: "FIFO operations", exam_name: "Other exam", submitted_at: "2026-11-27T10:00:00Z", ai_feedback_state: "pending", ai_suggested_score: null };

afterEach(cleanup);

describe("grading queue results", () => {
  it("combines search and filters, resets them and keeps review links", async () => {
    const user = userEvent.setup();
    const refresh = vi.fn();
    render(<GradingQueueResults items={[first, second]} typeFiltered={false} resetType={vi.fn()} refresh={refresh} />);
    expect(screen.getAllByRole("link", { name: "Review response" })[0].getAttribute("href")).toContain("/b/b");
    await user.selectOptions(screen.getByLabelText("Sort by"), "oldest");
    expect(screen.getAllByRole("link", { name: "Review response" })[0].getAttribute("href")).toContain("/a/a");
    await user.type(screen.getByRole("searchbox", { name: "Search responses" }), "sorted input");
    expect(screen.getByText("Binary search needs sorted input")).toBeTruthy();
    expect(screen.queryByText("FIFO operations")).toBeNull();
    await user.selectOptions(screen.getByLabelText("AI feedback status"), "waiting");
    expect(screen.getByText("No responses match your filters.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.getAllByRole("link", { name: "Review response" })).toHaveLength(2);
    await user.selectOptions(screen.getByLabelText("Exam"), screen.getByRole("option", { name: "Showcase — CS-100" }));
    expect(screen.getByText("Showing 1 of 2 responses")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(refresh).toHaveBeenCalledOnce();
  });
  it("exposes exact filter labels and keyboard focus order", async () => {
    const user = userEvent.setup();
    render(<GradingQueueResults items={[first, second]} typeFiltered={false} resetType={vi.fn()} refresh={vi.fn()} />);
    const search = screen.getByRole("searchbox", { name: /^Search responses$/ });
    const exam = screen.getByRole("combobox", { name: /^Exam$/ });
    const feedback = screen.getByRole("combobox", { name: /^AI feedback status$/ });
    const sort = screen.getByRole("combobox", { name: /^Sort by$/ });
    expect(screen.getByLabelText("Exam", { exact: true })).toBe(exam);
    expect(screen.getByLabelText("AI feedback status", { exact: true })).toBe(feedback);
    expect(screen.getByLabelText("Sort by", { exact: true })).toBe(sort);
    await user.click(search);
    await user.tab();
    expect(document.activeElement).toBe(exam);
    await user.tab();
    expect(document.activeElement).toBe(feedback);
    await user.tab();
    expect(document.activeElement).toBe(sort);
  });
  it("distinguishes an empty queue from filtered results and can reset the type filter", async () => {
    const resetType = vi.fn();
    const { rerender } = render(<GradingQueueResults items={[]} typeFiltered={false} resetType={resetType} refresh={vi.fn()} />);
    expect(screen.getByText("No written responses are waiting for review.")).toBeTruthy();
    rerender(<GradingQueueResults items={[]} typeFiltered resetType={resetType} refresh={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Show all responses" }));
    expect(resetType).toHaveBeenCalledOnce();
  });
});
