import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import AdminDashboardScreen from "./AdminDashboardScreen";
import {
  getDashboardOverview,
  type DashboardOverview,
} from "@/lib/admin-dashboard-api";
import { ApiError } from "@/lib/api-client";

const mockHandleError = vi.fn();
let mockSession = {
  token: "admin-token" as string | null,
  ready: true,
  handleError: mockHandleError,
};

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => mockSession,
}));

vi.mock("@/lib/admin-dashboard-api", () => ({
  getDashboardOverview: vi.fn(),
}));

const mockedGetOverview = vi.mocked(getDashboardOverview);

const sampleOverview: DashboardOverview = {
  registered_learners: 486,
  completed_attempts: 312,
  participating_learners: 127,
  pending_question_reviews: 18,
  review_breakdown: {
    submitted: 11,
    in_review: 7,
  },
  attempts_by_exam: [
    { exam_id: "exam-1", title: "Agile Fundamentals", count: 142 },
    { exam_id: "exam-2", title: "Scrum Roles & Events", count: 96 },
  ],
  filters: { period: "30" },
  generated_at: "2026-11-18T10:00:00Z",
};

describe("AdminDashboardScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = {
      token: "admin-token",
      ready: true,
      handleError: mockHandleError,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it("renders session check status before auth is ready", () => {
    mockSession = {
      token: null,
      ready: false,
      handleError: mockHandleError,
    };

    render(<AdminDashboardScreen />);
    expect(screen.getByRole("status").textContent).toBe("Checking session...");
    expect(mockedGetOverview).not.toHaveBeenCalled();
  });

  it("loads overview data and renders header, KPIs, activity cards, and quick actions", async () => {
    mockedGetOverview.mockResolvedValueOnce(sampleOverview);

    render(<AdminDashboardScreen />);

    await waitFor(() => {
      expect(screen.getByText("486")).toBeTruthy();
    });

    expect(
      screen.getByRole("heading", { level: 1, name: "Dashboard Overview" }),
    ).toBeTruthy();
    expect(screen.getByText("312")).toBeTruthy();
    expect(screen.getByText("127")).toBeTruthy();
    expect(screen.getAllByText("18")).toHaveLength(2);
    expect(
      screen.getByRole("cell", { name: "Agile Fundamentals" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: /Create Question/i })).toBeTruthy();
  });

  it("refetches when period or exam filters change and waits when custom dates are incomplete", async () => {
    const user = userEvent.setup();
    mockedGetOverview.mockResolvedValue(sampleOverview);

    render(<AdminDashboardScreen />);

    await waitFor(() => {
      expect(mockedGetOverview).toHaveBeenCalledWith("admin-token", {
        period: "30",
        from: undefined,
        to: undefined,
        exam_id: undefined,
      });
    });

    await user.selectOptions(screen.getByLabelText("Reporting period"), "7");

    await waitFor(() => {
      expect(mockedGetOverview).toHaveBeenLastCalledWith("admin-token", {
        period: "7",
        from: undefined,
        to: undefined,
        exam_id: undefined,
      });
    });

    const callCountBeforeCustom = mockedGetOverview.mock.calls.length;
    await user.selectOptions(
      screen.getByLabelText("Reporting period"),
      "custom",
    );

    expect(mockedGetOverview).toHaveBeenCalledTimes(callCountBeforeCustom);
    expect(screen.getByRole("status").textContent).toBe(
      "Select a start and end date to apply the custom period.",
    );
  });

  it("renders AdminAccessDenied when the API responds with 403 Forbidden", async () => {
    mockedGetOverview.mockRejectedValueOnce(new ApiError(403, "Forbidden"));

    render(<AdminDashboardScreen />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          level: 1,
          name: "You don't have access to this page",
        }),
      ).toBeTruthy();
    });
  });

  it("delegates 401 Unauthorized errors to handleError", async () => {
    const authError = new ApiError(401, "Unauthorized");
    mockedGetOverview.mockRejectedValueOnce(authError);

    render(<AdminDashboardScreen />);

    await waitFor(() => {
      expect(mockHandleError).toHaveBeenCalledWith(authError);
    });
  });

  it("renders in-layout error banner and per-card Unavailable states on API failure, then retries", async () => {
    const user = userEvent.setup();
    mockedGetOverview
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(sampleOverview);

    render(<AdminDashboardScreen />);

    await waitFor(() => {
      expect(screen.getAllByRole("alert")[0].textContent).toContain(
        "Network error",
      );
    });

    expect(screen.getAllByText("Unavailable").length).toBeGreaterThanOrEqual(4);

    const retryButtons = screen.getAllByRole("button", { name: "Retry" });
    await user.click(retryButtons[0]);

    await waitFor(() => {
      expect(screen.getByText("486")).toBeTruthy();
    });
  });
});
