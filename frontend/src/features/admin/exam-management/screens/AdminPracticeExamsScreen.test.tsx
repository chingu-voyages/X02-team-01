import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AdminPracticeExamsScreen from "./AdminPracticeExamsScreen";
import {
  getAdminCategories,
  getAdminCertifications,
} from "@/features/admin/catalog/api/admin-catalog-api";
import {
  createAdminPracticeExam,
  deleteAdminPracticeExam,
  getAdminPracticeExam,
  getAdminPracticeExams,
  setAdminPracticeExamPublication,
  updateAdminPracticeExam,
} from "@/features/admin/exam-management/api/admin-practice-exam-api";
import { ApiError } from "@/shared/api/api-client";
import type {
  AdminCategory,
  AdminCertification,
} from "@/features/admin/catalog/types/admin-catalog-api.types";
import type { AdminPracticeExam } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";

const { mockHandleError } = vi.hoisted(() => ({
  mockHandleError: vi.fn(),
}));

let mockSession = {
  token: "admin-token" as string | null,
  role: "administrator" as string | null,
  ready: true,
  handleError: mockHandleError,
};

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => mockSession,
}));

vi.mock("@/features/admin/exam-management/components/ExamQuestionMixFields", () => ({
  default: () => <div data-testid="question-mix-fields" />,
}));

vi.mock("@/features/admin/catalog/api/admin-catalog-api", () => ({
  getAdminCertifications: vi.fn(),
  getAdminCategories: vi.fn(),
}));

vi.mock("@/features/admin/exam-management/api/admin-practice-exam-api", () => ({
  getAdminPracticeExams: vi.fn(),
  getAdminPracticeExam: vi.fn(),
  createAdminPracticeExam: vi.fn(),
  updateAdminPracticeExam: vi.fn(),
  setAdminPracticeExamPublication: vi.fn(),
  deleteAdminPracticeExam: vi.fn(),
  practiceExamNotReadyDetail: vi.fn(() => null),
}));

const mockedGetExams = vi.mocked(getAdminPracticeExams);
const mockedGetCerts = vi.mocked(getAdminCertifications);
const mockedGetCats = vi.mocked(getAdminCategories);
const mockedCreateExam = vi.mocked(createAdminPracticeExam);
const mockedUpdateExam = vi.mocked(updateAdminPracticeExam);
const mockedSetPublication = vi.mocked(setAdminPracticeExamPublication);
const mockedDeleteExam = vi.mocked(deleteAdminPracticeExam);
const mockedGetExam = vi.mocked(getAdminPracticeExam);

const certifications: AdminCertification[] = [
  {
    id: "cert-1",
    name: "AWS Cloud Practitioner",
    code: "CLF-C02",
    passing_threshold_pct: 70,
    feedback_mode: "immediate",
    is_published: true,
  },
];

const categories: AdminCategory[] = [
  {
    id: "cat-1",
    certification_id: "cert-1",
    certification_name: "AWS Cloud Practitioner",
    name: "Security",
    is_published: true,
  },
];

const initialExam: AdminPracticeExam = {
  id: "exam-1",
  name: "Security Foundations Exam",
  certification_id: "cert-1",
  certification_name: "AWS Cloud Practitioner",
  category_id: "cat-1",
  category_name: "Security",
  status: "draft",
  question_count: 10,
  short_answer_count: 0,
  essay_count: 0,
  readiness: {
    ready: true,
    required_question_count: 10,
    eligible_question_count: 15,
    issues: [],
  },
};

describe("AdminPracticeExamsScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = {
      token: "admin-token",
      role: "administrator",
      ready: true,
      handleError: mockHandleError,
    };
    mockedGetExams.mockResolvedValue([initialExam]);
    mockedGetCerts.mockResolvedValue(certifications);
    mockedGetCats.mockResolvedValue(categories);
    mockedGetExam.mockResolvedValue(initialExam);
  });

  afterEach(() => {
    cleanup();
  });

  it("blocks non-administrator sessions with an alert", () => {
    mockSession = {
      token: "contributor-token",
      role: "contributor",
      ready: true,
      handleError: mockHandleError,
    };

    render(<AdminPracticeExamsScreen />);

    expect(screen.getByRole("alert").textContent).toBe(
      "Administrator access is required to manage practice exams.",
    );
    expect(mockedGetExams).not.toHaveBeenCalled();
  });

  it("discards a pending publication callback when the session changes", async () => {
    const user = userEvent.setup();
    let rejectPublication!: (error: Error) => void;
    mockedSetPublication.mockReturnValueOnce(new Promise((_, reject) => {
      rejectPublication = reject;
    }));
    const { rerender } = render(<AdminPracticeExamsScreen />);
    await screen.findByRole("heading", { name: initialExam.name });
    await user.click(screen.getByRole("button", { name: "Publish exam" }));
    await user.click(screen.getByRole("button", { name: "Confirm publish" }));
    expect(mockedSetPublication).toHaveBeenCalledTimes(1);

    mockedGetExams.mockResolvedValueOnce([]);
    mockSession = { ...mockSession, token: "new-admin-token" };
    rerender(<AdminPracticeExamsScreen />);
    expect(screen.queryByRole("heading", { name: initialExam.name })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    await screen.findByText("No practice exams yet. Create a Draft to get started.");
    await act(async () => rejectPublication(new ApiError(401, "Expired")));
    expect(mockHandleError).not.toHaveBeenCalled();
  });

  it("loads exams, creates a new draft exam, and selects it", async () => {
    const user = userEvent.setup();
    const createdExam: AdminPracticeExam = {
      ...initialExam,
      id: "exam-2",
      name: "IAM Deep Dive",
      question_count: 15,
      readiness: {
        ...initialExam.readiness,
        required_question_count: 15,
      },
    };
    mockedCreateExam.mockResolvedValue(createdExam);

    render(<AdminPracticeExamsScreen />);

    expect(
      await screen.findByRole("heading", { name: "Practice exams" }),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "New exam" }));

    await user.type(screen.getByLabelText("Exam name"), "IAM Deep Dive");
    await user.selectOptions(screen.getByLabelText("Category"), "cat-1");
    const countInput = screen.getByLabelText("Question count (1–100)");
    await user.clear(countInput);
    await user.type(countInput, "15");

    await user.click(screen.getByRole("button", { name: "Create draft" }));

    await waitFor(() => {
      expect(mockedCreateExam).toHaveBeenCalledWith("admin-token", {
        name: "IAM Deep Dive",
        certification_id: "cert-1",
        category_id: "cat-1",
        question_count: 15,
        short_answer_count: 0,
        essay_count: 0,
      });
    });

    expect(
      await screen.findByText(
        "“IAM Deep Dive” was created as a Draft. Review readiness before publishing.",
      ),
    ).toBeTruthy();
  });

  it("publishes a ready draft exam through confirmation dialog", async () => {
    const user = userEvent.setup();
    mockedSetPublication.mockResolvedValue({
      ...initialExam,
      status: "published",
    });

    render(<AdminPracticeExamsScreen />);

    await screen.findByRole("heading", { name: "Security Foundations Exam" });

    await user.click(screen.getByRole("button", { name: "Publish exam" }));
    expect(
      screen.getByRole("dialog", { name: "Publish practice exam?" }),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Confirm publish" }));

    await waitFor(() => {
      expect(mockedSetPublication).toHaveBeenCalledWith(
        "admin-token",
        "exam-1",
        true,
      );
    });

    expect(
      await screen.findByText(
        "“Security Foundations Exam” is now Published and available to learners.",
      ),
    ).toBeTruthy();
  });

  it("deletes an unpublished/draft exam and removes it from the list", async () => {
    const user = userEvent.setup();
    mockedDeleteExam.mockResolvedValue(undefined);

    render(<AdminPracticeExamsScreen />);

    await screen.findByRole("heading", { name: "Security Foundations Exam" });

    await user.click(screen.getByRole("button", { name: "Delete exam" }));
    expect(
      screen.getByRole("dialog", { name: "Delete practice exam?" }),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Confirm delete" }));

    await waitFor(() => {
      expect(mockedDeleteExam).toHaveBeenCalledWith("admin-token", "exam-1");
    });

    expect(
      await screen.findByText(
        "“Security Foundations Exam” was deleted successfully.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("No practice exams yet. Create a Draft to get started."),
    ).toBeTruthy();
  });

  it("protects an exam from future delete attempts when backend reports existing learner attempts", async () => {
    const user = userEvent.setup();
    mockedDeleteExam.mockRejectedValue(
      new ApiError(409, "Practice exam has attempts", {
        code: "PRACTICE_EXAM_HAS_ATTEMPTS",
      }),
    );

    render(<AdminPracticeExamsScreen />);

    await screen.findByRole("heading", { name: "Security Foundations Exam" });

    await user.click(screen.getByRole("button", { name: "Delete exam" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));

    expect(await screen.findByText("Exam cannot be deleted")).toBeTruthy();
    expect(screen.getByText("Protected learner history")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Delete exam" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("edits an existing exam and saves updated question count", async () => {
    const user = userEvent.setup();
    mockedUpdateExam.mockResolvedValue({
      ...initialExam,
      question_count: 25,
      readiness: {
        ...initialExam.readiness,
        required_question_count: 25,
      },
    });

    render(<AdminPracticeExamsScreen />);

    await screen.findByRole("heading", { name: "Security Foundations Exam" });

    await user.click(screen.getByRole("button", { name: "Edit exam" }));

    const countInput = screen.getByLabelText("Question count (1–100)");
    await user.clear(countInput);
    await user.type(countInput, "25");

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(mockedUpdateExam).toHaveBeenCalledWith(
        "admin-token",
        "exam-1",
        expect.objectContaining({
          question_count: 25,
        }),
      );
    });

    expect(
      await screen.findByText(
        "Changes saved for “Security Foundations Exam”. Review readiness before publishing.",
      ),
    ).toBeTruthy();
  });
});
