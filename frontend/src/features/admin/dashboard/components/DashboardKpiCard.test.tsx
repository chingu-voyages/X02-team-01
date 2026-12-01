import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Users } from "lucide-react";

import DashboardKpiCard from "./DashboardKpiCard";

describe("DashboardKpiCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders formatted metric value, scope badge, subtitle, and tooltip", () => {
    render(
      <DashboardKpiCard
        label="Registered Learners"
        value={1486}
        badgeText="All time"
        badgeVariant="neutral"
        subtitle="Learners and Contributors"
        tooltip="Current snapshot of all Learner and Contributor accounts"
        icon={Users}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 3, name: "Registered Learners" }),
    ).toBeTruthy();
    expect(screen.getByText("1,486")).toBeTruthy();
    expect(screen.getByText("All time")).toBeTruthy();
    expect(screen.getByText("Learners and Contributors")).toBeTruthy();
    expect(
      screen.getByLabelText(
        "Current snapshot of all Learner and Contributor accounts",
      ),
    ).toBeTruthy();
  });

  it("renders Unavailable state with em dash and Retry action when unavailable or value is null", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <DashboardKpiCard
        label="Completed Attempts"
        value={null}
        badgeText="Selected period"
        badgeVariant="accent"
        subtitle="Last 30 days"
        tooltip="Finalized attempts"
        icon={Users}
        isUnavailable
        onRetry={onRetry}
      />,
    );

    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByText("Unavailable")).toBeTruthy();
    expect(screen.queryByText("Selected period")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
