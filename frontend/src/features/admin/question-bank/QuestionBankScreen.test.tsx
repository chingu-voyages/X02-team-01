import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QuestionBankScreen from "./QuestionBankScreen";
import {
  getAdminCategories,
  getAdminCertifications,
} from "@/lib/admin-catalog-api";
import { getManagedQuestions } from "@/lib/admin-question-api";
import { ApiError } from "@/lib/api-client";
import type { AdminQuestionBankItem } from "@/types/admin-question-api.types";

const { mockHandleError } = vi.hoisted(() => ({
  mockHandleError: vi.fn(),
}));

let mockSearchParams = new URLSearchParams();
let mockSession = {
  token: "admin-token" as string | null,
  role: "administrator" as string | null,
  ready: true,
  handleError: mockHandleError,
};

vi.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
}));

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => mockSession,
}));

vi.mock("@/lib/admin-catalog-api", () => ({
  getAdminCertifications: vi.fn(),
  getAdminCategories: vi.fn(),
}));

vi.mock("@/lib/admin-question-api", () => ({
  getManagedQuestions: vi.fn(),
}));

const mockedGetQuestions = vi.mocked(getManagedQuestions);
const mockedGetCertifications = vi.mocked(getAdminCertifications);
const mockedGetCategories = vi.mocked(getAdminCategories);

const sampleCertification = {
  id: "cert-1",
  name: "AWS Cloud Practitioner",
  code: "CLF-C02",
  passing_threshold_pct: 70,
  feedback_mode: "immediate" as const,
  is_published: true,
};

const sampleCategory = {
  id: "cat-1",
  certification_id: "cert-1",
  certification_name: "AWS Cloud Practitioner",
  name: "Security",
  is_published: true,
};

const sampleQuestion: AdminQuestionBankItem = {
  question_id: "33333333-3333-4333-8333-333333333333",
  question_version_id: "44444444-4444-4444-8444-444444444444",
  version_number: 1,
  question_preview: "What is AWS IAM?",
  certification_id: "cert-1",
  certification_name: "AWS Cloud Practitioner",
  category_id: "cat-1",
  category_name: "Security",
  difficulty: "medium",
  question_type: "multiple_choice",
  review_status: "submitted",
  publication_status: "draft",
  is_flagged: false,
  has_image: false,
  created_by_id: "user-1",
  last_updated: "2026-11-18T12:00:00Z",
};

describe("QuestionBankScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    mockSession = {
      token: "admin-token",
      role: "administrator",
      ready: true,
      handleError: mockHandleError,
    };

    mockedGetCertifications.mockResolvedValue([sampleCertification]);
    mockedGetCategories.mockResolvedValue([sampleCategory]);
    mockedGetQuestions.mockResolvedValue({
      items: [sampleQuestion],
      count: 1,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("does not reuse old results when returning to a filter with a new request pending", async () => {
    type Response = Awaited<ReturnType<typeof getManagedQuestions>>;
    let resolveOther!: (value: Response) => void;
    let resolveFresh!: (value: Response) => void;
    const other = new Promise<Response>((resolve) => {
      resolveOther = resolve;
    });
    const fresh = new Promise<Response>((resolve) => {
      resolveFresh = resolve;
    });
    const updated = {
      ...sampleQuestion,
      question_preview: "Updated question after concurrent review",
    };
    const outdated = {
      ...sampleQuestion,
      question_preview: "Late results from the other filter",
    };
    mockedGetQuestions
      .mockResolvedValueOnce({ items: [sampleQuestion], count: 1 })
      .mockReturnValueOnce(other)
      .mockReturnValueOnce(fresh);

    render(<QuestionBankScreen />);
    await screen.findByText(sampleQuestion.question_preview);
    const workflow = screen.getByLabelText("Workflow status");

    // A -> B -> A, with both subsequent requests still pending.
    fireEvent.change(workflow, { target: { value: "pending" } });
    await waitFor(() => expect(mockedGetQuestions).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(sampleQuestion.question_preview)).toBeNull();
    fireEvent.change(workflow, { target: { value: "all" } });
    await waitFor(() => expect(mockedGetQuestions).toHaveBeenCalledTimes(3));

    expect(screen.queryByText(sampleQuestion.question_preview)).toBeNull();
    expect(screen.getByText("Updating questions...")).toBeTruthy();

    await act(async () => {
      resolveFresh({ items: [updated], count: 1 });
    });
    expect(await screen.findByText(updated.question_preview)).toBeTruthy();

    await act(async () => {
      resolveOther({ items: [outdated], count: 1 });
    });
    expect(screen.queryByText(outdated.question_preview)).toBeNull();
    expect(screen.getByText(updated.question_preview)).toBeTruthy();
  });

  it("renders session check status before auth is ready", () => {
    mockSession = {
      token: null,
      role: null,
      ready: false,
      handleError: mockHandleError,
    };

    render(<QuestionBankScreen />);

    expect(screen.getByRole("status").textContent).toBe("Checking session...");
    expect(mockedGetQuestions).not.toHaveBeenCalled();
  });

  it("renders header actions, filters, and question results for administrators", async () => {
    render(<QuestionBankScreen />);

    expect(await screen.findByText("What is AWS IAM?")).toBeTruthy();

    expect(
      screen.getByRole("heading", { level: 1, name: "Question Bank" }),
    ).toBeTruthy();

    const importLink = screen.getByRole("link", { name: /Import Questions/i });
    expect(importLink.getAttribute("href")).toBe("/admin/questions/import");

    const createLink = screen.getByRole("link", { name: /Create Question/i });
    expect(createLink.getAttribute("href")).toBe("/admin/questions/new");
  });

  it("initializes the workflow filter from the review_status URL query parameter", async () => {
    mockSearchParams = new URLSearchParams("review_status=review_queue");

    render(<QuestionBankScreen />);

    await waitFor(() => {
      expect(mockedGetQuestions).toHaveBeenCalledWith(
        "admin-token",
        expect.objectContaining({
          review_status: "review_queue",
          page: 1,
          page_size: 50,
        }),
      );
    });

    expect(
      (screen.getByLabelText("Workflow status") as HTMLSelectElement).value,
    ).toBe("review_queue");
  });

  it("renders AdminAccessDenied immediately when role is learner", () => {
    mockSession = {
      token: "learner-token",
      role: "learner",
      ready: true,
      handleError: mockHandleError,
    };

    render(<QuestionBankScreen />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "You don't have access to this page",
      }),
    ).toBeTruthy();
    expect(mockedGetQuestions).not.toHaveBeenCalled();
  });

  it("delegates 401 Unauthorized errors to handleError", async () => {
    const authError = new ApiError(401, "Unauthorized");
    mockedGetQuestions.mockRejectedValueOnce(authError);

    render(<QuestionBankScreen />);

    await waitFor(() => {
      expect(mockHandleError).toHaveBeenCalledWith(authError);
    });
  });

  it("displays an inline error alert when loading questions fails and retries on click", async () => {
    const user = userEvent.setup();
    mockedGetQuestions
      .mockRejectedValueOnce(new ApiError(503, "Service Unavailable"))
      .mockResolvedValueOnce({
        items: [sampleQuestion],
        count: 1,
      });

    render(<QuestionBankScreen />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Unable to load questions.");

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("What is AWS IAM?")).toBeTruthy();
  });
});