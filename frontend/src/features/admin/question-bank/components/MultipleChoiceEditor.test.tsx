import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import MultipleChoiceEditor from "./MultipleChoiceEditor";
import type { OptionState } from "@/features/admin/question-bank/utils/question-form-utils";

const baseOptions: OptionState[] = [
  { id: "option-1", text: "First option", isCorrect: true },
  { id: "option-2", text: "Second option", isCorrect: false },
  { id: "option-3", text: "", isCorrect: false },
];

describe("MultipleChoiceEditor", () => {
  const onToggleMultiple = vi.fn();
  const onSetCorrectOption = vi.fn();
  const onUpdateOption = vi.fn();
  const onAddOption = vi.fn();
  const onRemoveOption = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders radio inputs in single-select mode and updates option text and selection", async () => {
    const user = userEvent.setup();

    render(
      <MultipleChoiceEditor
        options={baseOptions}
        allowsMultipleAnswers={false}
        disabled={false}
        onToggleMultiple={onToggleMultiple}
        onSetCorrectOption={onSetCorrectOption}
        onUpdateOption={onUpdateOption}
        onAddOption={onAddOption}
        onRemoveOption={onRemoveOption}
      />,
    );

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect((radios[0] as HTMLInputElement).checked).toBe(true);

    await user.click(screen.getByLabelText("Mark option 2 correct"));
    expect(onSetCorrectOption).toHaveBeenCalledWith(1, true);

    await user.type(screen.getByPlaceholderText("Option C"), "Third option");
    expect(onUpdateOption).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Add option" }));
    expect(onAddOption).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Remove option 3" }));
    expect(onRemoveOption).toHaveBeenCalledWith(2);
  });

  it("renders checkboxes in multi-select mode and hides remove buttons when only two options remain", async () => {
    const user = userEvent.setup();

    render(
      <MultipleChoiceEditor
        options={baseOptions.slice(0, 2)}
        allowsMultipleAnswers
        disabled={false}
        error="Select at least one correct answer."
        onToggleMultiple={onToggleMultiple}
        onSetCorrectOption={onSetCorrectOption}
        onUpdateOption={onUpdateOption}
        onAddOption={onAddOption}
        onRemoveOption={onRemoveOption}
      />,
    );

    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    // 1 toggle checkbox + 2 option checkboxes
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /Remove option/ })).toBeNull();
    expect(screen.getByText("Select at least one correct answer.")).toBeTruthy();

    await user.click(
      screen.getByRole("checkbox", { name: "Allow multiple correct answers" }),
    );
    expect(onToggleMultiple).toHaveBeenCalledWith(false);
  });
});