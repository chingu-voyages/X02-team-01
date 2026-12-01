import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import CompletedAttemptsCard from "./CompletedAttemptsCard";
import type { AttemptByExam } from "@/features/admin/shared/api/admin-dashboard-api";

const sampleRows: AttemptByExam[] = [
  { exam_id: "exam-1", title: "Agile Fundamentals", count: 142 },
  { exam_id: "exam-2", title: "Scrum Roles & Events", count: 96 },
];

describe("CompletedAttemptsCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the exam attempts table and View Exam Performance link", () => {
    render(
      <CompletedAttemptsCard
        attemptsByExam={sampleRows}
        periodScopeLabel="20 Oct – 18 Nov 2026 (UTC) · All exams"
        dateRangeShortLabel="20 Oct – 18 Nov 2026 UTC"
        isAllTime={false}
        isUnavailable={false}
        onShowAllTime={vi.fn()}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "Completed Attempts by Exam",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Agile Fundamentals")).toBeTruthy();
    expect(screen.getByText("142")).toBeTruthy();
    expect(screen.getByText("Scrum Roles & Events")).toBeTruthy();
    expect(screen.getByText("96")).toBeTruthy();

    const performanceLink = screen.getByRole("link", {
      name: /View Exam Performance/i,
    });
    expect(performanceLink.getAttribute("href")).toBe(
      "/admin/dashboard/question-rates",
    );
  });

  it("renders empty state with Show all time button when filtered period has no attempts", async () => {
    const user = userEvent.setup();
    const onShowAllTime = vi.fn();

    render(
      <CompletedAttemptsCard
        attemptsByExam={[]}
        periodScopeLabel="12–18 Nov 2026 (UTC) · All exams"
        dateRangeShortLabel="12–18 Nov 2026 UTC"
        isAllTime={false}
        isUnavailable={false}
        onShowAllTime={onShowAllTime}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByText("No completed attempts in this period"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /No practice exams were completed during 12–18 Nov 2026 UTC/,
      ),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Show all time" }));
    expect(onShowAllTime).toHaveBeenCalledTimes(1);
  });

  it("hides Show all time button when already viewing all time", () => {
    render(
      <CompletedAttemptsCard
        attemptsByExam={[]}
        periodScopeLabel="All time · UTC · All exams"
        dateRangeShortLabel="All time · UTC"
        isAllTime
        isUnavailable={false}
        onShowAllTime={vi.fn()}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Show all time" })).toBeNull();
  });

  it("renders inline error alert and Try again button when unavailable", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <CompletedAttemptsCard
        attemptsByExam={[]}
        periodScopeLabel="20 Oct – 18 Nov 2026 (UTC) · All exams"
        dateRangeShortLabel="20 Oct – 18 Nov 2026 UTC"
        isAllTime={false}
        isUnavailable
        onShowAllTime={vi.fn()}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "Attempt data is unavailable",
    );

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
