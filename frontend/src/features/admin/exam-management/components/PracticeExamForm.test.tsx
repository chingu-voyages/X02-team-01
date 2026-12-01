import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PracticeExamForm from "./PracticeExamForm";
import type {
  AdminCategory,
  AdminCertification,
} from "@/features/admin/catalog/types/admin-catalog-api.types";
import type { AdminPracticeExam } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";

vi.mock("@/features/admin/exam-management/components/ExamQuestionMixFields", () => ({
  default: () => <div data-testid="question-mix-fields" />,
}));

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
    name: "Cloud Concepts",
    is_published: true,
  },
];

const unpublishedExam: AdminPracticeExam = {
  id: "exam-1",
  name: "Cloud Concepts Mock",
  certification_id: "cert-1",
  certification_name: "AWS Cloud Practitioner",
  category_id: "cat-1",
  category_name: "Cloud Concepts",
  status: "unpublished",
  question_count: 12,
  short_answer_count: 0,
  essay_count: 0,
  readiness: {
    ready: true,
    required_question_count: 12,
    eligible_question_count: 10,
    issues: [],
  },
};

function renderForm(
  overrides: Partial<React.ComponentProps<typeof PracticeExamForm>> = {},
) {
  return render(
    <PracticeExamForm
      token="admin-token"
      editingExam={null}
      certifications={certifications}
      matchingCategories={categories}
      name=""
      certificationId="cert-1"
      categoryId=""
      questionCount="10"
      exactQuestionMix
      shortAnswerCount="0"
      essayCount="0"
      formError=""
      fieldErrors={{}}
      saving={false}
      actionBusy={false}
      countOnly={false}
      availableQuestionCount={null}
      exceedsAvailableQuestions={false}
      nameInputRef={createRef()}
      countInputRef={createRef()}
      certificationInputRef={createRef()}
      categoryInputRef={createRef()}
      formFeedbackRef={createRef()}
      onNameChange={vi.fn()}
      onCertificationChange={vi.fn()}
      onCategoryChange={vi.fn()}
      onQuestionCountChange={vi.fn()}
      onExactQuestionMixChange={vi.fn()}
      onShortAnswerCountChange={vi.fn()}
      onEssayCountChange={vi.fn()}
      onClearFieldError={vi.fn()}
      onClearFormFeedback={vi.fn()}
      onCancel={vi.fn()}
      onSubmit={vi.fn((event) => event.preventDefault())}
      {...overrides}
    />,
  );
}

describe("PracticeExamForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders create mode fields, handles input changes, and submits", async () => {
    const user = userEvent.setup();
    const onNameChange = vi.fn();
    const onCategoryChange = vi.fn();
    const onSubmit = vi.fn((event: React.FormEvent<HTMLFormElement>) =>
      event.preventDefault(),
    );

    renderForm({ onNameChange, onCategoryChange, onSubmit });

    expect(
      screen.getByRole("heading", { name: "Create a practice exam" }),
    ).toBeTruthy();

    await user.type(screen.getByLabelText("Exam name"), "Practice Set A");
    expect(onNameChange).toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText("Category"), "cat-1");
    expect(onCategoryChange).toHaveBeenCalledWith("cat-1");

    await user.click(screen.getByRole("button", { name: "Create draft" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("locks name, certification, and category in count-only mode and warns when count exceeds availability", () => {
    renderForm({
      editingExam: unpublishedExam,
      name: unpublishedExam.name,
      categoryId: "cat-1",
      questionCount: "12",
      countOnly: true,
      availableQuestionCount: 10,
      exceedsAvailableQuestions: true,
    });

    expect(
      screen.getByRole("heading", { name: "Edit practice exam" }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("Exam name") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByLabelText("Certification") as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByLabelText("Category") as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByLabelText("Question count (1–100)") as HTMLInputElement)
        .disabled,
    ).toBe(false);

    expect(screen.getByText("Not enough eligible questions")).toBeTruthy();
    expect(
      screen.getByText(/Requested 12; available 10\. Add 2 eligible questions/),
    ).toBeTruthy();
  });

  it("displays field validation alert summary and inline field error", () => {
    renderForm({
      fieldErrors: {
        name: "Enter an exam name (1–255 characters).",
      },
    });

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Check the highlighted fields")).toBeTruthy();
    expect(
      screen.getByText("Enter an exam name (1–255 characters)."),
    ).toBeTruthy();
  });
});