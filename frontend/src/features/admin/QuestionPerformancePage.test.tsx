import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import QuestionPerformancePage from "@/features/admin/QuestionPerformancePage";
import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import { getQuestionAnswerRates } from "@/lib/admin-dashboard-api";

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: vi.fn(),
}));

vi.mock("@/lib/admin-dashboard-api", () => ({
  getQuestionAnswerRates: vi.fn(),
}));

const mockHandleError = vi.fn();

const sampleRows = [
  {
    question_id: "q-1",
    question_version_id: "v-1",
    version_number: 2,
    question_preview: "What is a process?",
    responses: 3,
    correct: 1,
    incorrect_or_unanswered: 2,
    correct_rate: 33.33,
    limited_sample: true,
  },
  {
    question_id: "q-2",
    question_version_id: "v-2",
    version_number: 1,
    question_preview: "Pick both memory kinds.",
    responses: 25,
    correct: 20,
    incorrect_or_unanswered: 5,
    correct_rate: 80.0,
    limited_sample: false,
  },
];

describe("QuestionPerformancePage (JHEP-117)", () => {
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

    render(<QuestionPerformancePage />);

    expect(screen.getByRole("status")).toBeTruthy();
    expect(getQuestionAnswerRates).not.toHaveBeenCalled();
  });

  it("renders the report table with rates and labels", async () => {
    vi.mocked(getQuestionAnswerRates).mockResolvedValue({
      items: sampleRows,
      count: 2,
    });

    render(<QuestionPerformancePage />);

    expect(await screen.findByText("What is a process?")).toBeTruthy();
    expect(screen.getByText("Pick both memory kinds.")).toBeTruthy();

    // Version column reflects the pinned version (AC5).
    expect(screen.getByText("v2")).toBeTruthy();
    expect(screen.getByText("v1")).toBeTruthy();

    // Rates and the limited-sample badge (AC4).
    expect(screen.getByText("33.3%")).toBeTruthy();
    expect(screen.getByText("80.0%")).toBeTruthy();
    expect(screen.getByText("Limited sample")).toBeTruthy();

    // Sum columns are present.
    expect(screen.getAllByText("3").length).toBeGreaterThan(0);
    expect(screen.getByText("25")).toBeTruthy();
  });

  it("shows N/A when the rate is unavailable", async () => {
    vi.mocked(getQuestionAnswerRates).mockResolvedValue({
      items: [
        {
          ...sampleRows[0],
          correct_rate: null,
          limited_sample: false,
        },
      ],
      count: 1,
    });

    render(<QuestionPerformancePage />);

    expect(await screen.findByText("N/A")).toBeTruthy();
  });

  it("shows an empty state when there is no data", async () => {
    vi.mocked(getQuestionAnswerRates).mockResolvedValue({ items: [], count: 0 });

    render(<QuestionPerformancePage />);

    expect(
      await screen.findByText(
        "No multiple-choice responses match the selected filters yet.",
      ),
    ).toBeTruthy();
  });

  it("shows an access-denied state on 403", async () => {
    vi.mocked(getQuestionAnswerRates).mockRejectedValue(
      new ApiError(403, "You do not have permission to perform this action."),
    );

    render(<QuestionPerformancePage />);

    expect(
      await screen.findByText(
        /You do not have permission to view the question performance report/,
      ),
    ).toBeTruthy();
  });

  it("delegates expired sessions to the auth handler", async () => {
    const authError = new ApiError(401, "Your session has expired.");
    vi.mocked(getQuestionAnswerRates).mockRejectedValue(authError);

    render(<QuestionPerformancePage />);

    await waitFor(() => {
      expect(mockHandleError).toHaveBeenCalledWith(authError);
    });
  });

  it("shows an error state with retry for server failures", async () => {
    const user = userEvent.setup();
    vi.mocked(getQuestionAnswerRates)
      .mockRejectedValueOnce(new Error("Network failure"))
      .mockResolvedValueOnce({ items: sampleRows, count: 2 });

    render(<QuestionPerformancePage />);

    expect(await screen.findByText("Network failure")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("What is a process?")).toBeTruthy();
    expect(getQuestionAnswerRates).toHaveBeenCalledTimes(2);
  });

  it("sends period, custom dates and search filters", async () => {
    const user = userEvent.setup();
    vi.mocked(getQuestionAnswerRates).mockResolvedValue({
      items: sampleRows,
      count: 2,
    });

    render(<QuestionPerformancePage />);

    await screen.findByText("What is a process?");
    expect(getQuestionAnswerRates).toHaveBeenCalledWith("admin-token", {
      period: "30",
      from: undefined,
      to: undefined,
      exam_id: undefined,
      q: undefined,
    });

    await user.selectOptions(screen.getByLabelText("Reporting period"), "custom");

    // Switching periods re-fetches; the date inputs remount after the
    // loading state resolves.
    const startInput = await screen.findByLabelText("Period start date");

    // Date inputs do not accept character-by-character typing in jsdom.
    fireEvent.change(startInput, { target: { value: "2026-01-01" } });
    await waitFor(() => {
      expect(screen.getByLabelText("Period end date")).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText("Period end date"), {
      target: { value: "2026-01-31" },
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Search questions by text")).toBeTruthy();
    });
    // The search also refetches on every keystroke; set it in one change
    // event instead of typing char-by-char through loading remounts.
    fireEvent.change(screen.getByLabelText("Search questions by text"), {
      target: { value: "process" },
    });

    await waitFor(() => {
      expect(getQuestionAnswerRates).toHaveBeenCalledWith("admin-token", {
        period: "custom",
        from: "2026-01-01",
        to: "2026-01-31",
        exam_id: undefined,
        q: "process",
      });
    });
  });
});

describe("QuestionPerformancePage custom-date gating (JHEP-117)", () => {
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
    vi.mocked(getQuestionAnswerRates).mockResolvedValue({
      items: sampleRows,
      count: 2,
    });

    const user = userEvent.setup();
    render(<QuestionPerformancePage />);

    await screen.findByText("What is a process?");
    const callsBefore = vi.mocked(getQuestionAnswerRates).mock.calls.length;

    await user.selectOptions(
      screen.getByLabelText("Reporting period"),
      "custom",
    );

    await waitFor(() => {
      expect(screen.getByText(/Select a start and end date/)).toBeTruthy();
    });
    expect(vi.mocked(getQuestionAnswerRates).mock.calls.length).toBe(
      callsBefore,
    );
    expect(screen.getByText("What is a process?")).toBeTruthy();
    expect(mockHandleError).not.toHaveBeenCalled();
  });
});
