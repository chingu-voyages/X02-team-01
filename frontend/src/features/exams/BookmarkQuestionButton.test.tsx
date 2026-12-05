import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BookmarkQuestionButton from "../exams/BookmarkQuestionButton";

afterEach(() => {
  cleanup();
});

describe("BookmarkQuestionButton", () => {
  it("renders unbookmarked state and accessible status by default", () => {
    render(<BookmarkQuestionButton canToggle onToggle={vi.fn()} />);

    const button = screen.getByRole("button", { name: /bookmark question/i });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Question not bookmarked",
    );
  });

  it("renders bookmarked state when isBookmarked is true", () => {
    render(
      <BookmarkQuestionButton isBookmarked canToggle onToggle={vi.fn()} />,
    );

    const button = screen.getByRole("button", { name: /bookmarked/i });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Question bookmarked");
  });

  it("calls onToggle once when clicked while enabled", () => {
    const onToggle = vi.fn();
    render(<BookmarkQuestionButton canToggle onToggle={onToggle} />);

    fireEvent.click(screen.getByRole("button", { name: /bookmark question/i }));

    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("disables interaction when canToggle is false, isSaving is true, or disabled is true", () => {
    const onToggle = vi.fn();

    const { rerender } = render(
      <BookmarkQuestionButton canToggle={false} onToggle={onToggle} />,
    );
    const button = screen.getByRole("button", { name: /bookmark question/i });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onToggle).not.toHaveBeenCalled();

    rerender(<BookmarkQuestionButton canToggle isSaving onToggle={onToggle} />);
    expect(button).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Saving bookmark...");

    rerender(<BookmarkQuestionButton canToggle disabled onToggle={onToggle} />);
    expect(button).toBeDisabled();
  });

  it("associates both status and external errorId via aria-describedby", () => {
    render(
      <>
        <BookmarkQuestionButton
          canToggle
          errorId="bookmark-error-msg"
          onToggle={vi.fn()}
        />
        <p id="bookmark-error-msg" role="alert">
          Unable to save bookmark.
        </p>
      </>,
    );

    const button = screen.getByRole("button", { name: /bookmark question/i });
    const status = screen.getByRole("status");

    expect(button).toHaveAttribute(
      "aria-describedby",
      `${status.id} bookmark-error-msg`,
    );
  });
});
