import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import OptionItem from "./OptionItem";

afterEach(cleanup);

describe("OptionItem multi-answer feedback states", () => {
  it("preserves checkbox states and distinguishes selected, missed, incorrect, and neutral options", () => {
    const correctOptionIds = ["opt-b", "opt-c"];

    render(
      <div>
        <OptionItem
          id="opt-a"
          position={1}
          option="Neutral unselected option"
          questionType="multiple"
          isSelected={false}
          onSelect={vi.fn()}
          isSubmitted={true}
          feedbackReleased={true}
          correctOptionIds={correctOptionIds}
        />
        <OptionItem
          id="opt-b"
          position={2}
          option="Selected correct option"
          questionType="multiple"
          isSelected={true}
          onSelect={vi.fn()}
          isSubmitted={true}
          feedbackReleased={true}
          correctOptionIds={correctOptionIds}
        />
        <OptionItem
          id="opt-c"
          position={3}
          option="Missed correct option"
          questionType="multiple"
          isSelected={false}
          onSelect={vi.fn()}
          isSubmitted={true}
          feedbackReleased={true}
          correctOptionIds={correctOptionIds}
        />
        <OptionItem
          id="opt-d"
          position={4}
          option="Selected incorrect option"
          questionType="multiple"
          isSelected={true}
          onSelect={vi.fn()}
          isSubmitted={true}
          feedbackReleased={true}
          correctOptionIds={correctOptionIds}
        />
      </div>,
    );

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(4);
    expect(checkboxes[0].getAttribute("aria-checked")).toBe("false");
    expect(checkboxes[1].getAttribute("aria-checked")).toBe("true");
    expect(checkboxes[2].getAttribute("aria-checked")).toBe("false");
    expect(checkboxes[3].getAttribute("aria-checked")).toBe("true");

    expect(screen.getByText("Correct")).toBeTruthy();
    expect(screen.getByText("Missed correct answer")).toBeTruthy();
    expect(screen.getByText("Incorrect")).toBeTruthy();
    expect(screen.queryByText("Selected")).toBeNull();
  });

  it("keeps single-answer post-submission behavior unchanged without missed-answer labels", () => {
    render(
      <OptionItem
        id="opt-b"
        position={2}
        option="Unselected single correct option"
        questionType="single"
        isSelected={false}
        onSelect={vi.fn()}
        isSubmitted={true}
        feedbackReleased={true}
        correctOptionIds={["opt-b"]}
      />,
    );

    expect(screen.getByText("Correct")).toBeTruthy();
    expect(screen.queryByText("Missed correct answer")).toBeNull();
  });
});