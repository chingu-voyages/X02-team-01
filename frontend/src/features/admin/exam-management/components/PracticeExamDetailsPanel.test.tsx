import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PracticeExamDetailsPanel from "./PracticeExamDetailsPanel";
import type { AdminCertification } from "@/features/admin/catalog/types/admin-catalog-api.types";
import type { AdminPracticeExam } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";

const certification: AdminCertification = {
  id: "cert-1",
  name: "Scrum Master",
  code: "PSM-I",
  passing_threshold_pct: 85,
  feedback_mode: "immediate",
  is_published: true,
};

const draftReadyExam: AdminPracticeExam = {
  id: "exam-1",
  name: "Scrum Fundamentals Mock",
  certification_id: "cert-1",
  certification_name: "Scrum Master",
  category_id: "cat-1",
  category_name: "Scrum Fundamentals",
  status: "draft",
  question_count: 10,
  short_answer_count: 0,
  essay_count: 0,
  readiness: {
    ready: true,
    required_question_count: 10,
    eligible_question_count: 14,
    issues: [],
  },
};

function renderDetails(
  overrides: Partial<React.ComponentProps<typeof PracticeExamDetailsPanel>> = {},
) {
  return render(
    <PracticeExamDetailsPanel
      selectedExam={draftReadyExam}
      selectedCertification={certification}
      selectedExamProtected={false}
      mobilePanel="details"
      controlsLocked={false}
      refreshing={false}
      successMessage={null}
      actionError={null}
      detailsHeadingRef={createRef()}
      actionErrorRef={createRef()}
      deleteTriggerRef={createRef()}
      onBackToList={vi.fn()}
      onOpenEdit={vi.fn()}
      onRefreshReadiness={vi.fn()}
      onRequestAction={vi.fn()}
      onRequestDeletion={vi.fn()}
      onRefreshAfterDeletionIssue={vi.fn()}
      {...overrides}
    />,
  );
}

describe("PracticeExamDetailsPanel", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders configuration details, readiness state, and triggers edit, publish, and delete", async () => {
    const user = userEvent.setup();
    const onOpenEdit = vi.fn();
    const onRequestAction = vi.fn();
    const onRequestDeletion = vi.fn();
    const onRefreshReadiness = vi.fn();

    renderDetails({
      onOpenEdit,
      onRequestAction,
      onRequestDeletion,
      onRefreshReadiness,
    });

    expect(
      screen.getByRole("heading", { name: "Scrum Fundamentals Mock" }),
    ).toBeTruthy();
    expect(screen.getByText("85%")).toBeTruthy();
    expect(screen.getByText("14")).toBeTruthy();
    expect(screen.getByText(/Ready to publish/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Edit exam" }));
    expect(onOpenEdit).toHaveBeenCalledTimes(1);

    await user.click(
      screen.getByRole("button", { name: "Recheck readiness" }),
    );
    expect(onRefreshReadiness).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Publish exam" }));
    expect(onRequestAction).toHaveBeenCalledWith("exam-1", "publish");

    await user.click(screen.getByRole("button", { name: "Delete exam" }));
    expect(onRequestDeletion).toHaveBeenCalledWith(draftReadyExam);
  });

  it("shows lock banner, unpublish button, and disables delete for published exams", async () => {
    const user = userEvent.setup();
    const onRequestAction = vi.fn();

    renderDetails({
      selectedExam: { ...draftReadyExam, status: "published" },
      onRequestAction,
    });

    expect(
      screen.getByText(
        "Unpublish the exam before editing its question count or mix.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit exam" })).toBeNull();
    expect(
      (screen.getByRole("button", { name: "Delete exam" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    await user.click(screen.getByRole("button", { name: "Unpublish exam" }));
    expect(onRequestAction).toHaveBeenCalledWith("exam-1", "unpublish");
  });

  it("shows readiness issues and disables publish when not ready", () => {
    renderDetails({
      selectedExam: {
        ...draftReadyExam,
        readiness: {
          ready: false,
          required_question_count: 10,
          eligible_question_count: 3,
          issues: [
            {
              code: "INSUFFICIENT_QUESTIONS",
              message: "Need at least 10 published questions.",
            },
          ],
        },
      },
    });

    expect(screen.getByText("Requirements not met")).toBeTruthy();
    expect(
      screen.getByText("Need at least 10 published questions."),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Publish exam",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("shows protected learner history callout and disables deletion", () => {
    renderDetails({
      selectedExam: { ...draftReadyExam, status: "unpublished" },
      selectedExamProtected: true,
    });

    expect(screen.getByText("Protected learner history")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Delete exam" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});