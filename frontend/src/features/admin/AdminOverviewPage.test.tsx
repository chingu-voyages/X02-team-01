import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import AdminOverviewPage from "@/features/admin/AdminOverviewPage";
import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import { getDashboardOverview } from "@/lib/admin-dashboard-api";

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: vi.fn(),
}));

vi.mock("@/lib/admin-dashboard-api", () => ({
  getDashboardOverview: vi.fn(),
}));

const mockHandleError = vi.fn();

const sampleOverview = {
  registered_learners: 12,
  completed_attempts: 34,
  participating_learners: 9,
  pending_question_reviews: 5,
  review_breakdown: { submitted: 3, in_review: 2 },
  attempts_by_exam: [
    { exam_id: "exam-1", title: "Scrum Master Practice", count: 20 },
    { exam_id: null, title: "Legacy (earlier exams)", count: 14 },
  ],
  filters: {},
  generated_at: "2026-01-01T00:00:00Z",
};

describe("AdminOverviewPage (JHEP-115)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useDemoSession).mockReturnValue({
      token: "admin-token",
      ready: true,
      handleError: mockHandleError,
    } as unknown as ReturnType<typeof useDemoSession>);
  });

  afterEach(cleanup);

  it("shows a loading state while the session resolves", () => {
    vi.mocked(useDemoSession).mockReturnValue({
      token: null,
      ready: false,
      handleError: mockHandleError,
    } as unknown as ReturnType<typeof useDemoSession>);

    render(<AdminOverviewPage />);

    expect(screen.getByRole("status").textContent).toBe(
      "Loading the dashboard...",
    );
    expect(getDashboardOverview).not.toHaveBeenCalled();
  });

  it("renders the four KPI cards, attention panel and attempts table", async () => {
    vi.mocked(getDashboardOverview).mockResolvedValue(sampleOverview);

    render(<AdminOverviewPage />);

    await waitFor(() => {
      expect(screen.getByText("Registered Learners")).toBeTruthy();
    });

    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getAllByText("34").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("9")).toBeTruthy();
    expect(screen.getAllByText("5").length).toBeGreaterThanOrEqual(2);

    expect(screen.getByText("Submitted")).toBeTruthy();
    expect(screen.getByText("In review")).toBeTruthy();

    // JHEP-115: the card's link opens the review queue (both states).
    const queueLink = screen.getByRole("link", { name: "Open Review Queue" });
    expect(queueLink.getAttribute("href")).toBe(
      "/admin/questions?review_status=review_queue",
    );

    expect(screen.getAllByText("Scrum Master Practice").length).toBeGreaterThan(0);
    expect(screen.getByText("Legacy (earlier exams)")).toBeTruthy();

  });

  it("shows an access-denied state on 403", async () => {
    vi.mocked(getDashboardOverview).mockRejectedValue(
      new ApiError(403, "You do not have permission to perform this action."),
    );

    render(<AdminOverviewPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /You do not have permission to view the Administrator dashboard/,
        ),
      ).toBeTruthy();
    });
    expect(mockHandleError).not.toHaveBeenCalled();
  });

  it("delegates expired sessions to the auth handler", async () => {
    const authError = new ApiError(401, "Your session has expired.");
    vi.mocked(getDashboardOverview).mockRejectedValue(authError);

    render(<AdminOverviewPage />);

    await waitFor(() => {
      expect(mockHandleError).toHaveBeenCalledWith(authError);
    });
  });

  it("shows an error state with retry for server failures", async () => {
    const user = userEvent.setup();
    vi.mocked(getDashboardOverview)
      .mockRejectedValueOnce(new Error("Network failure"))
      .mockResolvedValueOnce(sampleOverview);

    render(<AdminOverviewPage />);

    expect(
      await screen.findByText("Network failure"),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Registered Learners")).toBeTruthy();
    expect(getDashboardOverview).toHaveBeenCalledTimes(2);
  });

  it("sends the selected period filter", async () => {
    const user = userEvent.setup();
    vi.mocked(getDashboardOverview).mockResolvedValue(sampleOverview);

    render(<AdminOverviewPage />);

    await screen.findByText("Registered Learners");
    expect(getDashboardOverview).toHaveBeenCalledWith("admin-token", {
      period: "30",
      from: undefined,
      to: undefined,
      exam_id: undefined,
    });

    await user.selectOptions(
      screen.getByLabelText("Reporting period"),
      "7",
    );

    await waitFor(() => {
      expect(getDashboardOverview).toHaveBeenCalledWith("admin-token", {
        period: "7",
        from: undefined,
        to: undefined,
        exam_id: undefined,
      });
    });
  });

  it("sends custom inclusive dates when the period is custom", async () => {
    const user = userEvent.setup();
    vi.mocked(getDashboardOverview).mockResolvedValue(sampleOverview);

    render(<AdminOverviewPage />);

    await screen.findByText("Registered Learners");

    await user.selectOptions(
      screen.getByLabelText("Reporting period"),
      "custom",
    );

    await user.type(screen.getByLabelText("Period start date"), "2026-01-01");
    await user.type(screen.getByLabelText("Period end date"), "2026-01-31");

    await waitFor(() => {
      expect(getDashboardOverview).toHaveBeenCalledWith("admin-token", {
        period: "custom",
        from: "2026-01-01",
        to: "2026-01-31",
        exam_id: undefined,
      });
    });
  });

  it("sends the exam filter when one exam is selected", async () => {
    const user = userEvent.setup();
    vi.mocked(getDashboardOverview).mockResolvedValue(sampleOverview);

    render(<AdminOverviewPage />);

    await screen.findByText("Registered Learners");

    await user.selectOptions(
      screen.getByLabelText("Exam filter"),
      "exam-1",
    );

    await waitFor(() => {
      expect(getDashboardOverview).toHaveBeenCalledWith("admin-token", {
        period: "30",
        from: undefined,
        to: undefined,
        exam_id: "exam-1",
      });
    });
  });

  it("renders all three management shortcuts", async () => {
    vi.mocked(getDashboardOverview).mockResolvedValue(sampleOverview);

    render(<AdminOverviewPage />);

    await screen.findByText("Registered Learners");

    expect(screen.getByRole("link", { name: /Create Question/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Manage Exams/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Manage Users/ })).toBeTruthy();
  });
});

describe("AdminOverviewPage custom-date gating (JHEP-115)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useDemoSession).mockReturnValue({
      token: "admin-token",
      ready: true,
      handleError: mockHandleError,
    } as unknown as ReturnType<typeof useDemoSession>);
  });

  afterEach(cleanup);

  it("does not call the API when the custom period opens without dates", async () => {
    vi.mocked(getDashboardOverview).mockResolvedValue(sampleOverview);

    const user = userEvent.setup();
    render(<AdminOverviewPage />);

    await screen.findByText("Registered Learners");
    const callsBefore = vi.mocked(getDashboardOverview).mock.calls.length;

    await user.selectOptions(screen.getByLabelText("Reporting period"), "custom");

    // The incomplete range never reaches the API; the previous data and
    // a hint stay visible instead of a 422 error page.
    await waitFor(() => {
      expect(
        screen.getByText(/Select a start and end date/),
      ).toBeTruthy();
    });
    expect(vi.mocked(getDashboardOverview).mock.calls.length).toBe(callsBefore);
    expect(screen.getByText("Registered Learners")).toBeTruthy();
    expect(mockHandleError).not.toHaveBeenCalled();
  });

  it("fetches exactly once once both custom dates are set", async () => {
    vi.mocked(getDashboardOverview).mockResolvedValue(sampleOverview);

    const user = userEvent.setup();
    render(<AdminOverviewPage />);

    await screen.findByText("Registered Learners");
    const callsBefore = vi.mocked(getDashboardOverview).mock.calls.length;

    await user.selectOptions(screen.getByLabelText("Reporting period"), "custom");
    await screen.findByText(/Select a start and end date/);

    fireEvent.change(screen.getByLabelText("Period start date"), {
      target: { value: "2026-01-01" },
    });
    await waitFor(() => {
      expect(
        screen.getByText(/Select a start and end date/),
      ).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText("Period end date"), {
      target: { value: "2026-01-31" },
    });

    await waitFor(() => {
      expect(vi.mocked(getDashboardOverview).mock.calls.length).toBe(
        callsBefore + 1,
      );
    });
    expect(vi.mocked(getDashboardOverview).mock.calls.at(-1)).toEqual([
      "admin-token",
      { period: "custom", from: "2026-01-01", to: "2026-01-31", exam_id: undefined },
    ]);
  });
});

describe("AdminOverviewPage inverted-date handling (JHEP-115)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useDemoSession).mockReturnValue({
      token: "admin-token",
      ready: true,
      handleError: mockHandleError,
    } as unknown as ReturnType<typeof useDemoSession>);
  });

  afterEach(cleanup);

  it("guides instead of erroring when the end date is before the start", async () => {
    vi.mocked(getDashboardOverview).mockResolvedValue(sampleOverview);

    const user = userEvent.setup();
    render(<AdminOverviewPage />);

    await screen.findByText("Registered Learners");
    const callsBefore = vi.mocked(getDashboardOverview).mock.calls.length;

    await user.selectOptions(screen.getByLabelText("Reporting period"), "custom");
    await screen.findByText(/Select a start and end date/);

    fireEvent.change(screen.getByLabelText("Period start date"), {
      target: { value: "2026-02-01" },
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Period end date")).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText("Period end date"), {
      target: { value: "2026-01-15" },
    });

    // The inverted range never reaches the API — guidance stays on
    // screen and the previous data is untouched.
    await waitFor(() => {
      expect(
        screen.getByText(/The end date must not be before the start date/),
      ).toBeTruthy();
    });
    expect(vi.mocked(getDashboardOverview).mock.calls.length).toBe(callsBefore);
    expect(screen.getByText("Registered Learners")).toBeTruthy();
    expect(mockHandleError).not.toHaveBeenCalled();
  });
});
