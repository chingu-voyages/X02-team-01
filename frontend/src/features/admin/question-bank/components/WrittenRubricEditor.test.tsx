import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import WrittenRubricEditor from "./WrittenRubricEditor";
import type { CriterionState } from "@/features/admin/question-bank/utils/question-form-utils";

vi.mock("@/shared/components/feedback/MarkdownPreview", () => ({
  default: ({ content }: { content: string }) => (
    <div data-testid="markdown-preview">{content}</div>
  ),
}));

const initialRubric: CriterionState[] = [
  { id: "criterion-1", name: "Explains encryption at rest", points: "2" },
  { id: "criterion-2", name: "Explains encryption in transit", points: "3" },
];

describe("WrittenRubricEditor", () => {
  const onExpectedAnswerChange = vi.fn();
  const onAddCriterion = vi.fn();
  const onUpdateCriterion = vi.fn();
  const onRemoveCriterion = vi.fn();
  const onCriteriaMarkdownChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("computes total points, toggles Markdown previews, and handles criterion actions", async () => {
    const user = userEvent.setup();

    render(
      <WrittenRubricEditor
        questionType="essay"
        expectedAnswer="**Model answer** details"
        rubric={initialRubric}
        criteriaMarkdown="- 2 pts for KMS"
        disabled={false}
        onExpectedAnswerChange={onExpectedAnswerChange}
        onAddCriterion={onAddCriterion}
        onUpdateCriterion={onUpdateCriterion}
        onRemoveCriterion={onRemoveCriterion}
        onCriteriaMarkdownChange={onCriteriaMarkdownChange}
      />,
    );

    expect(screen.getByText("5 points")).toBeTruthy();

    const previewButtons = screen.getAllByRole("button", {
      name: "Preview Markdown",
    });
    expect(previewButtons).toHaveLength(2);

    await user.click(previewButtons[0]);
    expect(screen.getByTestId("markdown-preview").textContent).toBe(
      "**Model answer** details",
    );

    await user.click(screen.getByRole("button", { name: "Add criterion" }));
    expect(onAddCriterion).toHaveBeenCalledTimes(1);

    await user.click(
      screen.getByRole("button", { name: "Remove criterion 2" }),
    );
    expect(onRemoveCriterion).toHaveBeenCalledWith("criterion-2");
  });

  it("displays field validation errors and hides remove button when only one criterion exists", () => {
    render(
      <WrittenRubricEditor
        questionType="short_answer"
        expectedAnswer=""
        rubric={[initialRubric[0]]}
        criteriaMarkdown=""
        disabled={false}
        expectedAnswerError="Expected answer is required for written questions."
        rubricError="Add at least one scoring criterion."
        onExpectedAnswerChange={onExpectedAnswerChange}
        onAddCriterion={onAddCriterion}
        onUpdateCriterion={onUpdateCriterion}
        onRemoveCriterion={onRemoveCriterion}
        onCriteriaMarkdownChange={onCriteriaMarkdownChange}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /Remove criterion/ }),
    ).toBeNull();
    expect(
      screen.getByText("Expected answer is required for written questions."),
    ).toBeTruthy();
    expect(
      screen.getByText("Add at least one scoring criterion."),
    ).toBeTruthy();
  });
});