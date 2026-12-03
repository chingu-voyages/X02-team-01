import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QuestionDetailScreen from "./QuestionDetailScreen";
import { getManagedQuestion } from "@/lib/admin-question-api";
import { ApiError } from "@/lib/api-client";
import type { AdminQuestionDetail } from "@/types/admin-question-api.types";

const adminPayload = btoa(
  JSON.stringify({ role: "administrator", sub: "admin-1" }),
);
const adminToken = `header.${adminPayload}.signature`;

const { mockHandleError, route } = vi.hoisted(() => ({
  mockHandleError: vi.fn(),
  route: { questionId: "33333333-3333-4333-8333-333333333333" },
}));

vi.mock("next/navigation", () => ({
  useParams: () => route,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => ({
    token: adminToken,
    ready: true,
    handleError: mockHandleError,
  }),
}));

vi.mock("@/lib/admin-question-api", () => ({
  getManagedQuestion: vi.fn(),
  publishManagedQuestion: vi.fn(),
  rejectManagedQuestion: vi.fn(),
  retireManagedQuestion: vi.fn(),
  requestQuestionChanges: vi.fn(),
  startQuestionReview: vi.fn(),
  submitManagedQuestion: vi.fn(),
}));

const mockedGetQuestion = vi.mocked(getManagedQuestion);

const writtenQuestion: AdminQuestionDetail = {
  question_id: "33333333-3333-4333-8333-333333333333",
  question_version_id: "44444444-4444-4444-8444-444444444444",
  version_number: 2,
  certification_id: "cert-1",
  certification_name: "AWS Solutions Architect",
  category_id: "cat-1",
  category_name: "Resilient Architectures",
  difficulty: "hard",
  question_text: "Design a multi-region active-active failover strategy.",
  question_type: "essay",
  allows_multiple_answers: false,
  explanation: "Route 53 latency routing with DynamoDB Global Tables.",
  review_status: "approved",
  publication_status: "active",
  review_note: null,
  is_flagged: false,
  created_by_id: "admin-1",
  submitted_by_id: "admin-1",
  last_updated: "2026-11-22T12:00:00Z",
  options: [],
  expected_answer: "Use Route 53 health checks and DynamoDB Global Tables.",
  max_points: 5,
  criteria_markdown: null,
  rubric: [
    { position: 1, name: "DNS routing configuration", points: 3 },
    { position: 2, name: "Data replication strategy", points: 2 },
  ],
  images: [],
};

describe("QuestionDetailScreen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    route.questionId = writtenQuestion.question_id;
  });

  afterEach(() => {
    cleanup();
  });

  it("does not reuse an old question when returning to its route before refresh completes", async () => {
    const otherQuestion = {
      ...writtenQuestion,
      question_id: "55555555-5555-4555-8555-555555555555",
      question_version_id: "66666666-6666-4666-8666-666666666666",
      question_text: "A different question with a late response.",
    };
    const updatedQuestion = {
      ...writtenQuestion,
      question_text: "Updated question content after concurrent review.",
    };
    let resolveOther!: (value: AdminQuestionDetail) => void;
    let resolveFresh!: (value: AdminQuestionDetail) => void;
    const other = new Promise<AdminQuestionDetail>((resolve) => {
      resolveOther = resolve;
    });
    const fresh = new Promise<AdminQuestionDetail>((resolve) => {
      resolveFresh = resolve;
    });
    mockedGetQuestion
      .mockResolvedValueOnce(writtenQuestion)
      .mockReturnValueOnce(other)
      .mockReturnValueOnce(fresh);

    const { rerender } = render(<QuestionDetailScreen />);
    await screen.findByText(writtenQuestion.question_text);

    route.questionId = otherQuestion.question_id;
    rerender(<QuestionDetailScreen />);
    await waitFor(() => expect(mockedGetQuestion).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(writtenQuestion.question_text)).toBeNull();

    route.questionId = writtenQuestion.question_id;
    rerender(<QuestionDetailScreen />);
    await waitFor(() => expect(mockedGetQuestion).toHaveBeenCalledTimes(3));
    expect(screen.queryByText(writtenQuestion.question_text)).toBeNull();
    expect(screen.getByText("Loading question details...")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retire" })).toBeNull();

    await act(async () => {
      resolveFresh(updatedQuestion);
    });
    expect(await screen.findByText(updatedQuestion.question_text)).toBeTruthy();

    await act(async () => {
      resolveOther(otherQuestion);
    });
    expect(screen.queryByText(otherQuestion.question_text)).toBeNull();
    expect(screen.getByText(updatedQuestion.question_text)).toBeTruthy();
  });

  it("renders written question details, rubric breakdown, and published status", async () => {
    mockedGetQuestion.mockResolvedValue(writtenQuestion);

    render(<QuestionDetailScreen />);

    expect(
      await screen.findByRole("heading", {
        name: "Question Details — Q-33333333",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText("Design a multi-region active-active failover strategy."),
    ).toBeTruthy();
    expect(
      screen.getByText("Use Route 53 health checks and DynamoDB Global Tables."),
    ).toBeTruthy();
    expect(screen.getByText("1. DNS routing configuration")).toBeTruthy();
    expect(screen.getByText("+3")).toBeTruthy();
    expect(screen.getByText("Current version v2")).toBeTruthy();
  });

  it("uses the same returned status in the question badge and record history", async () => {
    mockedGetQuestion.mockResolvedValue({
      ...writtenQuestion,
      review_status: "pending",
      publication_status: "draft",
      review_note: "Clarify the rubric.",
    });
    render(<QuestionDetailScreen />);
    await screen.findByText(writtenQuestion.question_text);
    expect(screen.getAllByText("Changes Requested", { exact: true })).toHaveLength(3);
    expect(screen.getByText("Status: Changes Requested")).toBeTruthy();
    expect(screen.queryByText("pending", { exact: true })).toBeNull();
  });

  it("hides the old question while another question loads", async () => {
    const nextQuestion = {
      ...writtenQuestion,
      question_id: "55555555-5555-4555-8555-555555555555",
      question_version_id: "66666666-6666-4666-8666-666666666666",
      question_text: "Explain the new architecture.",
    };
    let resolveNext!: (value: AdminQuestionDetail) => void;
    const pendingNext = new Promise<AdminQuestionDetail>((resolve) => {
      resolveNext = resolve;
    });
    mockedGetQuestion.mockResolvedValueOnce(writtenQuestion).mockReturnValueOnce(pendingNext);
    const { rerender } = render(<QuestionDetailScreen />);
    await screen.findByText(writtenQuestion.question_text);

    route.questionId = nextQuestion.question_id;
    rerender(<QuestionDetailScreen />);
    expect(screen.queryByText(writtenQuestion.question_text)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading question details");
    resolveNext(nextQuestion);
    expect(await screen.findByText(nextQuestion.question_text)).toBeTruthy();
  });

  it("renders 404 error state and retries loading when requested", async () => {
    const user = userEvent.setup();
    mockedGetQuestion
      .mockRejectedValueOnce(new ApiError(404, "Not Found"))
      .mockResolvedValueOnce(writtenQuestion);

    render(<QuestionDetailScreen />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Question not found or you do not have access to it.",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(mockedGetQuestion).toHaveBeenCalledTimes(2);
    });
    expect(
      await screen.findByRole("heading", {
        name: "Question Details — Q-33333333",
      }),
    ).toBeTruthy();
  });
});