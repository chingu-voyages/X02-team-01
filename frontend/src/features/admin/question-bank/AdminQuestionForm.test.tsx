import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

import AdminQuestionForm from "./AdminQuestionForm";
import { getManagedQuestion, uploadManagedQuestionImage } from "@/lib/admin-question-api";
import { ApiError } from "@/lib/api-client";
import type { PracticeCategory } from "@/types/category-api.types";
import type { AdminQuestionDetail } from "@/types/admin-question-api.types";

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

vi.mock("@/lib/admin-question-api", () => ({
  getManagedQuestion: vi.fn(),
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

  it("restores a disabled AI preference and hides the control for essays", async () => {
    const user = userEvent.setup();

    render(
      <AdminQuestionForm
        mode="edit"
        token="admin-token"
        categories={categories}
        initialQuestion={{
          ...activeQuestion,
          question_type: "short_answer",
          ai_assistance_enabled: false,
          publication_status: "draft",
          review_status: "pending",
          expected_answer: null,
          options: [],
          rubric: [{ position: 1, name: "Accuracy", points: 2 }],
          max_points: 2,
        }}
        onUnauthorized={onUnauthorized}
        onSubmit={vi.fn()}
      />,
    );

    const control = screen.getByRole("checkbox", {
      name: "Enable AI assistance",
    });

    expect(control).not.toBeChecked();
    await user.click(control);
    expect(control).toBeChecked();

    await user.selectOptions(
      screen.getByLabelText(/Question type/i),
      "essay",
    );

    expect(
      screen.queryByRole("checkbox", {
        name: "Enable AI assistance",
      }),
    ).not.toBeInTheDocument();
  });

  it("shows administrator feedback while editing a returned draft", () => {
    render(
      <AdminQuestionForm
        mode="edit"
        token="contributor-token"
        categories={categories}
        initialQuestion={{
          ...activeQuestion,
          publication_status: "draft",
          review_status: "pending",
          review_note: "Clarify the example and explain the correct answer.",
        }}
        onUnauthorized={onUnauthorized}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.getByText("Administrator feedback")).toBeInTheDocument();
    expect(screen.getByText("Clarify the example and explain the correct answer.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Enter the question text...")).not.toBeDisabled();
  });

  it("validates required fields and submits a new multiple-choice draft", async () => {
    const user = userEvent.setup();
    const onSubmit = vi
      .fn()
      .mockResolvedValue({ question_id: "99999999-9999-4999-8999-999999999999", question_version_id: "v-1", last_updated: "2026-11-30T00:00:00.123456Z", review_status: "pending", publication_status: "draft" });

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
    const onSubmit = vi.fn().mockResolvedValue({ question_id: "written-id-1", question_version_id: "v-1", last_updated: "2026-11-30T00:00:00.123456Z", review_status: "pending", publication_status: "draft" });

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
    const onSubmit = vi.fn().mockResolvedValue({ question_id: "created-q-id", question_version_id: "v-1", last_updated: "2026-11-30T00:00:00.123456Z", review_status: "pending", publication_status: "draft" });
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
      "v-1|2026-11-30T00:00:00.123456Z|pending|draft",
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
      "v-1|2026-11-30T00:00:00.123456Z|pending|draft",
    );
  });

  it("preserves unsaved text and options after a conflicting save", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(409, "Conflict", "Review the latest version."));
    render(<AdminQuestionForm mode="edit" token="admin-token" categories={categories}
      initialQuestion={activeQuestion} onUnauthorized={onUnauthorized} onSubmit={onSubmit} />);
    const prompt = screen.getByPlaceholderText("Enter the question text...");
    const option = screen.getByPlaceholderText("Option A");
    await user.clear(prompt);
    await user.type(prompt, "My unsaved question");
    await user.clear(option);
    await user.type(option, "My unsaved answer");
    const save = screen.getByRole("button", { name: "Save Draft Revision" });
    await user.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent("Your unsaved changes are still in this editor.");
    expect(prompt).toHaveValue("My unsaved question");
    expect(option).toHaveValue("My unsaved answer");
    expect(save).toBeDisabled();
    await user.click(save);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockedUploadImage).not.toHaveBeenCalled();
    const latest = screen.getByRole("link", { name: "View latest version (new tab)" });
    expect(latest).toHaveAttribute("href", `/admin/questions/${activeQuestion.question_id}`);
    expect(latest).toHaveAttribute("target", "_blank");
    const fetchLatest = vi.mocked(getManagedQuestion);
    fetchLatest.mockReset();
    fetchLatest.mockRejectedValueOnce(new Error("Network unavailable"))
      .mockResolvedValueOnce({ ...activeQuestion, question_text: "Other administrator's question",
        question_version_id: "version-2", version_number: 2 });
    const compare = screen.getByRole("button", { name: "Compare latest version" });
    expect(fetchLatest).not.toHaveBeenCalled();
    await user.click(compare);
    expect(await screen.findByText("Unable to load the latest version. Try again.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Compare latest version" }));
    const saved = await screen.findByLabelText("Latest saved question");
    expect((saved as HTMLTextAreaElement).value).toContain("Other administrator's question");
    const unsaved = screen.getByLabelText("Your unsaved changes");
    expect((unsaved as HTMLTextAreaElement).value).toContain("My unsaved question");
    expect((unsaved as HTMLTextAreaElement).value).toContain("My unsaved answer");
    expect(fetchLatest).toHaveBeenCalledTimes(2);
    expect(fetchLatest).toHaveBeenLastCalledWith("admin-token", activeQuestion.question_id);
    expect(prompt).toHaveValue("My unsaved question");
    expect(save).toBeDisabled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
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
