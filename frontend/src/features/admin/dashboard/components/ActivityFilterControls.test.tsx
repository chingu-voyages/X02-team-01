import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ActivityFilterControls from "./ActivityFilterControls";
import type { AttemptByExam } from "@/features/admin/shared/api/admin-dashboard-api";

const sampleExams: AttemptByExam[] = [
  { exam_id: "exam-1", title: "Agile Fundamentals", count: 142 },
  { exam_id: null, title: "Legacy Exam", count: 5 },
  { exam_id: "exam-2", title: "Scrum Roles & Events", count: 96 },
];

describe("ActivityFilterControls", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders period and exam selects, excluding rows without an exam_id", async () => {
    const user = userEvent.setup();
    const onPeriodChange = vi.fn();
    const onExamFilterChange = vi.fn();

    render(
      <ActivityFilterControls
        period="30"
        fromDate=""
        toDate=""
        examFilter=""
        exams={sampleExams}
        dateRangeLabel="20 Oct – 18 Nov 2026 (UTC)"
        filtersIncomplete={false}
        onPeriodChange={onPeriodChange}
        onFromDateChange={vi.fn()}
        onToDateChange={vi.fn()}
        onExamFilterChange={onExamFilterChange}
      />,
    );

    expect(screen.getByText("20 Oct – 18 Nov 2026 (UTC)")).toBeTruthy();

    const examSelect = screen.getByLabelText("Practice exam");
    expect(screen.queryByRole("option", { name: "Legacy Exam" })).toBeNull();
    expect(
      screen.getByRole("option", { name: "Agile Fundamentals" }),
    ).toBeTruthy();

    await user.selectOptions(screen.getByLabelText("Reporting period"), "7");
    expect(onPeriodChange).toHaveBeenCalledWith("7");

    await user.selectOptions(examSelect, "exam-2");
    expect(onExamFilterChange).toHaveBeenCalledWith("exam-2");
  });

  it("renders custom date inputs and validation guidance when custom period is selected", async () => {
    const user = userEvent.setup();
    const onFromDateChange = vi.fn();
    const onToDateChange = vi.fn();

    const { rerender } = render(
      <ActivityFilterControls
        period="custom"
        fromDate=""
        toDate=""
        examFilter=""
        exams={sampleExams}
        dateRangeLabel="Custom range · UTC"
        filtersIncomplete
        onPeriodChange={vi.fn()}
        onFromDateChange={onFromDateChange}
        onToDateChange={onToDateChange}
        onExamFilterChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("status").textContent).toBe(
      "Select a start and end date to apply the custom period.",
    );

    await user.type(screen.getByLabelText("From (UTC)"), "2026-11-10");
    expect(onFromDateChange).toHaveBeenCalledWith("2026-11-10");

    rerender(
      <ActivityFilterControls
        period="custom"
        fromDate="2026-11-10"
        toDate="2026-11-05"
        examFilter=""
        exams={sampleExams}
        dateRangeLabel="10 Nov 2026 – 5 Nov 2026 (UTC)"
        filtersIncomplete
        onPeriodChange={vi.fn()}
        onFromDateChange={onFromDateChange}
        onToDateChange={onToDateChange}
        onExamFilterChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("status").textContent).toBe(
      "The end date must not be before the start date.",
    );
  });
});
