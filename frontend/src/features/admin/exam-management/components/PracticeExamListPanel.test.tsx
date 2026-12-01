import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PracticeExamListPanel from "./PracticeExamListPanel";
import type { AdminPracticeExam } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";

const exams: AdminPracticeExam[] = [
  {
    id: "exam-1",
    name: "Scrum Fundamentals Mock",
    certification_id: "cert-1",
    certification_name: "Scrum Master",
    category_id: "cat-1",
    category_name: "Scrum Fundamentals",
    status: "published",
    question_count: 10,
    short_answer_count: 0,
    essay_count: 0,
    readiness: {
      ready: true,
      required_question_count: 10,
      eligible_question_count: 12,
      issues: [],
    },
  },
  {
    id: "exam-2",
    name: "Agile Estimation Drill",
    certification_id: "cert-1",
    certification_name: "Scrum Master",
    category_id: "cat-2",
    category_name: "Planning",
    status: "draft",
    question_count: 20,
    short_answer_count: 2,
    essay_count: 0,
    readiness: {
      ready: false,
      required_question_count: 20,
      eligible_question_count: 5,
      issues: [],
    },
  },
];

describe("PracticeExamListPanel", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders exam rows, marks the active item, and triggers search, filter, select, and refresh", async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn();
    const onSearchChange = vi.fn();
    const onStatusFilterChange = vi.fn();
    const onSelectExam = vi.fn();

    render(
      <PracticeExamListPanel
        exams={exams}
        filteredExams={exams}
        selectedExamId="exam-1"
        statusFilter="all"
        search=""
        mobilePanel="list"
        controlsLocked={false}
        refreshing={false}
        deletionNotice="“Old Exam” was deleted successfully."
        actionError={null}
        listHeadingRef={createRef()}
        actionErrorRef={createRef()}
        onRefresh={onRefresh}
        onSearchChange={onSearchChange}
        onStatusFilterChange={onStatusFilterChange}
        onSelectExam={onSelectExam}
      />,
    );

    expect(
      screen.getByText("“Old Exam” was deleted successfully."),
    ).toBeTruthy();

    const activeRow = screen.getByRole("button", {
      name: "Manage Scrum Fundamentals Mock",
    });
    expect(activeRow.getAttribute("aria-current")).toBe("true");

    await user.click(
      screen.getByRole("button", { name: "Manage Agile Estimation Drill" }),
    );
    expect(onSelectExam).toHaveBeenCalledWith("exam-2");

    await user.click(screen.getByRole("button", { name: "Draft" }));
    expect(onStatusFilterChange).toHaveBeenCalledWith("draft");

    await user.type(screen.getByLabelText("Search practice exams"), "Scrum");
    expect(onSearchChange).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Refresh exam list" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("renders empty states when no exams exist or filters match nothing", () => {
    const { rerender } = render(
      <PracticeExamListPanel
        exams={[]}
        filteredExams={[]}
        selectedExamId={null}
        statusFilter="all"
        search=""
        mobilePanel="list"
        controlsLocked={false}
        refreshing={false}
        deletionNotice=""
        actionError={null}
        listHeadingRef={createRef()}
        actionErrorRef={createRef()}
        onRefresh={vi.fn()}
        onSearchChange={vi.fn()}
        onStatusFilterChange={vi.fn()}
        onSelectExam={vi.fn()}
      />,
    );

    expect(
      screen.getByText("No practice exams yet. Create a Draft to get started."),
    ).toBeTruthy();

    rerender(
      <PracticeExamListPanel
        exams={exams}
        filteredExams={[]}
        selectedExamId={null}
        statusFilter="unpublished"
        search="missing"
        mobilePanel="list"
        controlsLocked={false}
        refreshing={false}
        deletionNotice=""
        actionError={null}
        listHeadingRef={createRef()}
        actionErrorRef={createRef()}
        onRefresh={vi.fn()}
        onSearchChange={vi.fn()}
        onStatusFilterChange={vi.fn()}
        onSelectExam={vi.fn()}
      />,
    );

    expect(
      screen.getByText("No practice exams match these filters."),
    ).toBeTruthy();
  });
});
