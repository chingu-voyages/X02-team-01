import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ExamActionConfirmation from "./ExamActionConfirmation";
import type { AdminPracticeExam } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";

const sampleExam: AdminPracticeExam = {
  id: "exam-1",
  name: "AWS Security Foundations",
  certification_id: "cert-1",
  certification_name: "AWS Cloud Practitioner",
  category_id: "cat-1",
  category_name: "Security",
  status: "draft",
  question_count: 15,
  short_answer_count: 2,
  essay_count: 1,
  readiness: {
    ready: true,
    required_question_count: 15,
    eligible_question_count: 20,
    issues: [],
  },
};

describe("ExamActionConfirmation", () => {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders publish confirmation with question count and mix summary, and handles Escape/confirm", async () => {
    const user = userEvent.setup();

    render(
      <ExamActionConfirmation
        exam={sampleExam}
        action="publish"
        busy={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "Publish practice exam?" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Publish “AWS Security Foundations” with 15 questions/),
    ).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Confirm publish" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("renders unpublish confirmation copy", () => {
    render(
      <ExamActionConfirmation
        exam={{ ...sampleExam, status: "published" }}
        action="unpublish"
        busy={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "Unpublish practice exam?" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/New learner attempts will be blocked/),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Confirm unpublish" }),
    ).toBeTruthy();
  });

  it("renders permanent delete warning details and locks buttons while busy", () => {
    render(
      <ExamActionConfirmation
        exam={{ ...sampleExam, status: "unpublished" }}
        action="delete"
        busy
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    const dialog = screen.getByRole("dialog", {
      name: "Delete practice exam?",
    });
    expect(dialog.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Unpublished")).toBeTruthy();
    expect(screen.getByText("15")).toBeTruthy();
    expect(screen.getByText("This action cannot be undone.")).toBeTruthy();

    expect(
      (screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Deleting..." }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});