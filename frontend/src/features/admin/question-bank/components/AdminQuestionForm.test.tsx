import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

import AdminQuestionForm from "./AdminQuestionForm";
import { uploadManagedQuestionImage } from "@/features/admin/question-bank/api/admin-question-api";
import { ApiError } from "@/shared/api/api-client";
import type { PracticeCategory } from "@/features/admin/catalog/types/category-api.types";
import type { AdminQuestionDetail } from "@/features/admin/question-bank/types/admin-question-api.types";

const { mockPush } = vi.hoisted(() => ({
  mockPush: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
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

vi.mock("@/features/admin/question-bank/api/admin-question-api", () => ({
  uploadManagedQuestionImage: vi.fn(),
  replaceManagedQuestionImage: vi.fn(),
  removeManagedQuestionImage: vi.fn(),
}));

const mockedUploadImage = vi.mocked(uploadManagedQuestionImage);

const categories: PracticeCategory[] = [
  {
    id: "cat-1",
    certification_id: "cert-1",
    certification_name: "AWS Cloud Practitioner",
    name: "Security & Compliance",
    available_question_count: 0,
  },
];

const activeQuestion: AdminQuestionDetail = {
  question_id: "33333333-3333-4333-8333-333333333333",
  question_version_id: "version-1",
  version_number: 1,
  certification_id: "cert-1",
  certification_name: "AWS Cloud Practitioner",
  category_id: "cat-1",
  category_name: "Security & Compliance",
  difficulty: "medium",
  question_text: "What is AWS IAM?",
  question_type: "multiple_choice",
  allows_multiple_answers: false,
  explanation: "IAM manages identities and permissions.",
  review_status: "approved",
  publication_status: "active",
  review_note: null,
  is_flagged: false,
  created_by_id: "user-1",
  submitted_by_id: "user-1",
  last_updated: "2026-11-20T10:00:00Z",
  options: [
    {
      position: 1,
      option_text: "Identity and Access Management",
      is_correct: true,
    },
    { position: 2, option_text: "Storage service", is_correct: false },
  ],
  expected_answer: null,
  max_points: null,
  criteria_markdown: null,
  rubric: [],
  images: [],
};

describe("AdminQuestionForm", () => {
  const onUnauthorized = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("validates required fields and submits a new multiple-choice draft", async () => {
    const user = userEvent.setup();
    const onSubmit = vi
      .fn()
      .mockResolvedValue("99999999-9999-4999-8999-999999999999");

    render(
      <AdminQuestionForm
        mode="create"
        token="admin-token"
        categories={categories}
        onUnauthorized={onUnauthorized}
        onSubmit={onSubmit}
      />,
    );

    // Attempt empty submit
    await user.click(screen.getByRole("button", { name: "Save Draft" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();

    // Fill out valid MCQ fields
    await user.type(
      screen.getByPlaceholderText("Enter the question text..."),
      "Which service provides DDoS protection?",
    );
    await user.type(screen.getByPlaceholderText("Option A"), "AWS Shield");
    await user.type(screen.getByPlaceholderText("Option B"), "Amazon S3");
    await user.click(screen.getByLabelText("Mark option 1 correct"));
    await user.type(
      screen.getByPlaceholderText(
        "Explain why the correct answer is correct...",
      ),
      "AWS Shield is a managed DDoS protection service.",
    );

    await user.click(screen.getByRole("button", { name: "Save Draft" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        certification_id: "cert-1",
        category_id: "cat-1",
        difficulty: "medium",
        question_text: "Which service provides DDoS protection?",
        question_type: "multiple_choice",
        allows_multiple_answers: false,
        explanation: "AWS Shield is a managed DDoS protection service.",
        options: [
          { option_text: "AWS Shield", is_correct: true },
          { option_text: "Amazon S3", is_correct: false },
        ],
        expected_answer: null,
        max_points: null,
        rubric: null,
        criteria_markdown: null,
      });
    });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(
        "/admin/questions/99999999-9999-4999-8999-999999999999",
      );
      // A successful save without media must not enter image recovery.
      expect(
        screen.queryByRole("button", { name: "Retry Image Upload" }),
      ).toBeNull();
    });
    expect(mockedUploadImage).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("submits a written essay question with rubric points summed into max_points", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue("written-id-1");

    render(
      <AdminQuestionForm
        mode="create"
        token="admin-token"
        categories={categories}
        onUnauthorized={onUnauthorized}
        onSubmit={onSubmit}
      />,
    );

    await user.selectOptions(screen.getByLabelText(/Question type/i), "essay");

    await user.type(
      screen.getByPlaceholderText("Enter the question text..."),
      "Explain the Shared Responsibility Model.",
    );
    await user.type(
      screen.getByPlaceholderText(
        "Enter the model answer (Markdown supported)...",
      ),
      "AWS manages security OF the cloud; customers manage security IN the cloud.",
    );

    const pointsInput = screen.getByLabelText("Criterion 1 points");
    await user.clear(pointsInput);
    await user.type(pointsInput, "4");

    await user.type(
      screen.getByPlaceholderText(
        "Explain why the correct answer is correct...",
      ),
      "Covers both sides of responsibility.",
    );

    await user.click(screen.getByRole("button", { name: "Save Draft" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          question_type: "essay",
          max_points: 4,
          rubric: [{ name: "Correct response", points: 4 }],
          options: [],
        }),
      );
    });
  });

  it("retains created question ID and allows retrying image upload if media fails", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue("created-q-id");
    mockedUploadImage
      .mockRejectedValueOnce(new ApiError(503, "Storage offline"))
      .mockResolvedValueOnce({
        id: "img-1",
        question_version_id: "v-1",
        position: 1,
        alt_text: "Architecture diagram",
        media_type: "image/png",
        url: "https://example.test/img.png",
      });

    render(
      <AdminQuestionForm
        mode="create"
        token="admin-token"
        categories={categories}
        onUnauthorized={onUnauthorized}
        onSubmit={onSubmit}
      />,
    );

    await user.type(
      screen.getByPlaceholderText("Enter the question text..."),
      "Identify the component shown.",
    );
    await user.type(screen.getByPlaceholderText("Option A"), "NAT Gateway");
    await user.type(
      screen.getByPlaceholderText("Option B"),
      "Internet Gateway",
    );
    await user.click(screen.getByLabelText("Mark option 1 correct"));
    await user.type(
      screen.getByPlaceholderText(
        "Explain why the correct answer is correct...",
      ),
      "It routes private subnet traffic.",
    );

    const fileInput = screen.getByLabelText(/Choose image/i);
    await user.upload(
      fileInput,
      new File(["png"], "diagram.png", { type: "image/png" }),
    );
    await user.type(screen.getByLabelText(/Alt text/i), "Architecture diagram");

    await user.click(screen.getByRole("button", { name: "Save Draft" }));

    expect(
      await screen.findByText(/image storage is temporarily unavailable/i),
    ).toBeTruthy();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(mockedUploadImage).toHaveBeenCalledWith(
      "admin-token",
      "created-q-id",
      expect.any(File),
      "Architecture diagram",
    );
    expect(mockPush).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Retry Image Upload" }),
    );

    await waitFor(() => {
      expect(mockedUploadImage).toHaveBeenCalledTimes(2);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith("/admin/questions/created-q-id");
      // Recovery is finished: it must not remain actionable after success.
      expect(
        screen.queryByRole("button", { name: "Retry Image Upload" }),
      ).toBeNull();
    });
    expect(mockedUploadImage).toHaveBeenNthCalledWith(
      2,
      "admin-token",
      "created-q-id",
      expect.any(File),
      "Architecture diagram",
    );
  });

  it("locks category and difficulty when editing an active published question", () => {
    render(
      <AdminQuestionForm
        mode="edit"
        token="admin-token"
        categories={categories}
        initialQuestion={activeQuestion}
        onUnauthorized={onUnauthorized}
        onSubmit={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Edit Question — Q-33333333" }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText(/Certification \/ Category/i) as HTMLSelectElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByLabelText("Difficulty") as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: "Save Draft Revision" }),
    ).toBeTruthy();
  });
});
