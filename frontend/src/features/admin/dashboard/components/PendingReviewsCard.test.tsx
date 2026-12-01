import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PendingReviewsCard from "./PendingReviewsCard";

describe("PendingReviewsCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders total pending count, Submitted and In Review rows, and Open Review Queue link", () => {
    render(
      <PendingReviewsCard
        totalPending={18}
        submittedCount={11}
        inReviewCount={7}
        isUnavailable={false}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "Pending Question Reviews",
      }),
    ).toBeTruthy();
    expect(screen.getByText("18")).toBeTruthy();
    expect(screen.getByText("11")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(
      screen.getByText(
        "11 Submitted + 7 In Review = 18 pending · Current snapshot",
      ),
    ).toBeTruthy();

    const queueLink = screen.getByRole("link", { name: /Open Review Queue/i });
    expect(queueLink.getAttribute("href")).toBe(
      "/admin/questions?review_status=review_queue",
    );
  });

  it("hides the total when one of the sub-counts fails to load and shows Try again", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <PendingReviewsCard
        totalPending={18}
        submittedCount={11}
        inReviewCount={null}
        isUnavailable={false}
        onRetry={onRetry}
      />,
    );

    expect(screen.queryByText("18")).toBeNull();
    expect(screen.getByText("11")).toBeTruthy();
    expect(screen.getByText("Unavailable")).toBeTruthy();
    expect(
      screen.getByText(
        "The total is hidden until both counts load, so it always matches the KPI card.",
      ),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
