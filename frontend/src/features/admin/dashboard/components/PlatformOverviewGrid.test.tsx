import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PlatformOverviewGrid from "./PlatformOverviewGrid";
import type { DashboardOverview } from "@/features/admin/shared/api/admin-dashboard-api";

const sampleOverview: DashboardOverview = {
  registered_learners: 486,
  completed_attempts: 312,
  participating_learners: 127,
  pending_question_reviews: 18,
  review_breakdown: {
    submitted: 11,
    in_review: 7,
  },
  attempts_by_exam: [],
  filters: {},
  generated_at: "2026-11-18T12:00:00Z",
};

describe("PlatformOverviewGrid", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders all four KPI cards in order with snapshot and period-scoped details", () => {
    render(
      <PlatformOverviewGrid
        overview={sampleOverview}
        periodScopeLabel="20 Oct – 18 Nov 2026 (UTC) · All exams"
        isUnavailable={false}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Platform Overview" }),
    ).toBeTruthy();

    const cardHeadings = screen
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);

    expect(cardHeadings).toEqual([
      "Registered Learners",
      "Pending Question Reviews",
      "Completed Attempts",
      "Participating Learners",
    ]);

    expect(screen.getByText("486")).toBeTruthy();
    expect(screen.getByText("18")).toBeTruthy();
    expect(screen.getByText("11 Submitted · 7 In Review")).toBeTruthy();
    expect(screen.getByText("312")).toBeTruthy();
    expect(screen.getByText("127")).toBeTruthy();
    expect(
      screen.getAllByText("20 Oct – 18 Nov 2026 (UTC) · All exams"),
    ).toHaveLength(2);
  });

  it("renders Unavailable and Retry controls across all four cards when unavailable", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <PlatformOverviewGrid
        overview={null}
        periodScopeLabel="Last 30 days"
        isUnavailable
        onRetry={onRetry}
      />,
    );

    expect(screen.getAllByText("Unavailable")).toHaveLength(4);
    const retryButtons = screen.getAllByRole("button", { name: "Retry" });
    expect(retryButtons).toHaveLength(4);

    await user.click(retryButtons[0]);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
