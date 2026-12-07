import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ExamPerformancePage from "@/features/admin/reports/exam-performance/ExamPerformancePage";
import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import { getExamPerformance } from "@/lib/admin-dashboard-api";

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: vi.fn(),
}));

vi.mock("@/lib/admin-dashboard-api", () => ({
  getExamPerformance: vi.fn(),
}));

const mockHandleError = vi.fn();

const sampleReport = {
  graded_attempts: 12,
  average_score_pct: 72.4,
  pass_count: 8,
  fail_count: 4,
  pass_rate: 66.7,
  fail_rate: 33.3,
  pending_grading: 2,
  by_exam: [
    {
      exam_id: "exam-1",
      title: "Scrum Master Practice",
      graded_attempts: 9,
      pass_count: 7,
      fail_count: 2,
      pass_rate: 77.8,
      fail_rate: 22.2,
      average_score_pct: 78.1,
      limited_sample: false,
    },
    {
      exam_id: null,
      title: "Legacy (earlier exams)",
      graded_attempts: 3,
      pass_count: 1,
      fail_count: 2,
      pass_rate: 33.3,
      fail_rate: 66.7,
      average_score_pct: 55.0,
      limited_sample: true,
    },
  ],
  filters: {},
  generated_at: "2026-01-01T00:00:00Z",
};

describe("ExamPerformancePage (JHEP-116)", () => {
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

    render(<ExamPerformancePage />);

    expect(screen.getByRole("status")).toBeTruthy();
    expect(getExamPerformance).not.toHaveBeenCalled();
  });

  it("renders the seven summary cards and the by-exam table", async () => {
    vi.mocked(getExamPerformance).mockResolvedValue(sampleReport);

    render(<ExamPerformancePage />);

    expect(await screen.findByText("Graded Attempts")).toBeTruthy();
    for (const label of [
      "Average Score",
      "Pass Count",
      "Fail Count",
      "Pass Rate",
      "Fail Rate",
      "Pending Grading",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }

    expect(screen.getByText("Scrum Master Practice")).toBeTruthy();
    expect(screen.getByText("Legacy (earlier exams)")).toBeTruthy();
    expect(screen.getByText("72.4%")).toBeTruthy();
    expect(screen.getAllByText("66.7%").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Limited sample")).toBeTruthy();
  });

  it("shows the pending-grading note when attempts await grading", async () => {
    vi.mocked(getExamPerformance).mockResolvedValue(sampleReport);

    render(<ExamPerformancePage />);

    expect(
      await screen.findByText(
        /2 attempts still awaiting written-answer grading/,
      ),
    ).toBeTruthy();
  });

  it("shows N/A rates when nothing is graded", async () => {
    vi.mocked(getExamPerformance).mockResolvedValue({
      graded_attempts: 0,
      average_score_pct: null,
      pass_count: 0,
      fail_count: 0,
      pass_rate: null,
      fail_rate: null,
      pending_grading: 0,
      by_exam: [],
      filters: {},
      generated_at: "2026-01-01T00:00:00Z",
    });

    render(<ExamPerformancePage />);

    expect(await screen.findAllByText("N/A").then((n) => n.length)).toBe(3);
    expect(
      screen.getByText("No completed graded attempts match the selected filters yet."),
    ).toBeTruthy();
  });

  it("shows an access-denied state on 403", async () => {
    vi.mocked(getExamPerformance).mockRejectedValue(
      new ApiError(403, "You do not have permission to perform this action."),
    );

    render(<ExamPerformancePage />);

    expect(
      await screen.findByText(
        /You do not have permission to view the exam performance report/,
      ),
    ).toBeTruthy();
    expect(mockHandleError).not.toHaveBeenCalled();
  });

  it("delegates expired sessions to the auth handler", async () => {
    const authError = new ApiError(401, "Your session has expired.");
    vi.mocked(getExamPerformance).mockRejectedValue(authError);

    render(<ExamPerformancePage />);

    await waitFor(() => {
      expect(mockHandleError).toHaveBeenCalledWith(authError);
    });
  });

  it("shows an error state with retry for server failures", async () => {
    const user = userEvent.setup();
    vi.mocked(getExamPerformance)
      .mockRejectedValueOnce(new Error("Network failure"))
      .mockResolvedValueOnce(sampleReport);

    render(<ExamPerformancePage />);

    expect(await screen.findByText("Network failure")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Graded Attempts")).toBeTruthy();
    expect(getExamPerformance).toHaveBeenCalledTimes(2);
  });

  it("sends period filters and gates incomplete custom ranges", async () => {
    const user = userEvent.setup();
    vi.mocked(getExamPerformance).mockResolvedValue(sampleReport);

    render(<ExamPerformancePage />);

    await screen.findByText("Graded Attempts");
    expect(getExamPerformance).toHaveBeenCalledWith("admin-token", {
      period: "30",
      from: undefined,
      to: undefined,
      exam_id: undefined,
      q: undefined,
    });
    const callsBefore = vi.mocked(getExamPerformance).mock.calls.length;

    await user.selectOptions(screen.getByLabelText("Reporting period"), "custom");

    await waitFor(() => {
      expect(screen.getByText(/Select a start and end date/)).toBeTruthy();
    });
    expect(vi.mocked(getExamPerformance).mock.calls.length).toBe(callsBefore);

    fireEvent.change(screen.getByLabelText("Period start date"), {
      target: { value: "2026-01-01" },
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Period end date")).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText("Period end date"), {
      target: { value: "2026-01-31" },
    });

    await waitFor(() => {
      expect(getExamPerformance).toHaveBeenCalledWith("admin-token", {
        period: "custom",
        from: "2026-01-01",
        to: "2026-01-31",
        exam_id: undefined,
        q: undefined,
      });
    });
  });
});


describe("ExamPerformancePage request concurrency (JHEP-248)", () => {
  type Report = Awaited<ReturnType<typeof getExamPerformance>>;

  function deferredReport() {
    let resolve!: (value: Report) => void;
    let reject!: (reason: unknown) => void;

    const promise = new Promise<Report>((res, rej) => {
      resolve = res;
      reject = rej;
    });

    return { promise, resolve, reject };
  }

  function mockSession(token: string | null) {
    vi.mocked(useDemoSession).mockReturnValue({
      token,
      ready: true,
      handleError: mockHandleError,
    } as unknown as ReturnType<typeof useDemoSession>);
  }

  beforeEach(() => {
    vi.resetAllMocks();
    mockSession("admin-token");
  });

  afterEach(cleanup);

  it.each(["success", "401", "403", "network"] as const)(
    "ignores an obsolete request settling with %s",
    async (outcome) => {
      const older = deferredReport();

      const latest = {
        ...sampleReport,
        by_exam: [
          {
            ...sampleReport.by_exam[0],
            title: "Newest report",
          },
        ],
      };

      vi.mocked(getExamPerformance)
        .mockResolvedValueOnce(sampleReport)
        .mockReturnValueOnce(older.promise)
        .mockResolvedValueOnce(latest);

      render(<ExamPerformancePage />);
      await screen.findByText("Scrum Master Practice");

      const search = screen.getByLabelText("Search exams by name");

      fireEvent.change(search, {
        target: { value: "old" },
      });

      expect(screen.getByLabelText("Search exams by name")).toBe(search);
      expect(screen.queryByText("Scrum Master Practice")).toBeNull();

      fireEvent.change(search, {
        target: { value: "new" },
      });

      await screen.findByText("Newest report");

      await act(async () => {
        if (outcome === "success") {
          older.resolve(sampleReport);
        } else if (outcome === "401") {
          older.reject(new ApiError(401, "Expired session"));
        } else if (outcome === "403") {
          older.reject(new ApiError(403, "Forbidden"));
        } else {
          older.reject(new Error("Old network failure"));
        }
      });

      expect(screen.getByText("Newest report")).toBeTruthy();
      expect(screen.queryByText("Scrum Master Practice")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(mockHandleError).not.toHaveBeenCalled();
    },
  );

  it("invalidates pending requests when custom dates are incomplete", async () => {
    const older = deferredReport();

    vi.mocked(getExamPerformance)
      .mockResolvedValueOnce(sampleReport)
      .mockReturnValueOnce(older.promise);

    render(<ExamPerformancePage />);
    await screen.findByText("Scrum Master Practice");

    fireEvent.change(screen.getByLabelText("Reporting period"), {
      target: { value: "7" },
    });

    fireEvent.change(screen.getByLabelText("Reporting period"), {
      target: { value: "custom" },
    });

    expect(getExamPerformance).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/Showing the previous report/)).toBeTruthy();

    await act(async () => {
      older.resolve({
        ...sampleReport,
        by_exam: [],
      });
    });

    expect(screen.getByText("Scrum Master Practice")).toBeTruthy();
  });

  it("does not expose the previous session's report", async () => {
    const older = deferredReport();
    const next = deferredReport();

    vi.mocked(getExamPerformance)
      .mockResolvedValueOnce(sampleReport)
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(next.promise);

    const { rerender } = render(<ExamPerformancePage />);

    await screen.findByText("Scrum Master Practice");

    fireEvent.change(screen.getByLabelText("Search exams by name"), {
      target: { value: "old session" },
    });

    mockSession("different-admin-token");
    rerender(<ExamPerformancePage />);

    expect(screen.queryByText("Scrum Master Practice")).toBeNull();

    await act(async () => {
      older.reject(new ApiError(401, "Old session expired"));
    });

    expect(mockHandleError).not.toHaveBeenCalled();

    await act(async () => {
      next.resolve({
        ...sampleReport,
        by_exam: [
          {
            ...sampleReport.by_exam[0],
            title: "New session report",
          },
        ],
      });
    });

    expect(screen.getByText("New session report")).toBeTruthy();
    expect(screen.queryByText("Scrum Master Practice")).toBeNull();
  });
});
