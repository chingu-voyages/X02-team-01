import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import QuestionDetailsSidebar from "./QuestionDetailsSidebar";

describe("QuestionDetailsSidebar", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders status, difficulty selector, and draft guidance", async () => {
    const user = userEvent.setup();
    const onDifficultyChange = vi.fn();

    render(
      <QuestionDetailsSidebar
        statusText="Draft"
        difficulty="medium"
        disabled={false}
        publishedRevision={false}
        onDifficultyChange={onDifficultyChange}
      />,
    );

    const statusInput = screen.getByLabelText("Status") as HTMLInputElement;
    expect(statusInput.value).toBe("Draft");
    expect(statusInput.readOnly).toBe(true);

    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    expect(onDifficultyChange).toHaveBeenCalledWith("hard");

    expect(
      screen.getByText(
        "Only an Administrator can approve or publish questions.",
      ),
    ).toBeTruthy();
  });

  it("shows live version lock message when editing a published revision", () => {
    render(
      <QuestionDetailsSidebar
        statusText="Draft revision (v3)"
        difficulty="easy"
        disabled
        publishedRevision
        versionNumber={2}
        onDifficultyChange={vi.fn()}
      />,
    );

    expect(
      (screen.getByLabelText("Difficulty") as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      screen.getByText(
        "Published version v2 stays unchanged until approval.",
      ),
    ).toBeTruthy();
  });
});