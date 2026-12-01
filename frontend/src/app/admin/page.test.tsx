import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import AdminOverviewPage from "./page";

vi.mock("@/features/admin/dashboard/screens/AdminDashboardScreen", () => ({
  default: () => <div data-testid="admin-dashboard-screen" />,
}));

describe("AdminOverviewPage", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders AdminDashboardScreen", () => {
    render(<AdminOverviewPage />);

    expect(screen.getByTestId("admin-dashboard-screen")).toBeTruthy();
  });
});
