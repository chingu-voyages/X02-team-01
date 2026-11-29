import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ResultNextSteps from "./ResultNextSteps";

const reviewHref = "/exams/11111111-1111-4111-8111-111111111111/review";
const reviewName = { name: "Review Answers", exact: true };

afterEach(cleanup);

describe("JHEP-73 review action accessibility", () => {
  it("uses one native link for review and a separate practice-exams action", () => {
    render(<ResultNextSteps reviewHref={reviewHref} />);

    const review = screen.getByRole("link", reviewName);
    const back = screen.getByRole("link", { name: "Back to practice exams" });
    expect(review.tagName).toBe("A");
    expect(review.getAttribute("href")).toBe(reviewHref);
    expect(back.getAttribute("href")).toBe("/categories");
    expect(screen.getAllByRole("link", reviewName)).toHaveLength(1);
    expect(screen.queryByRole("button", reviewName)).toBeNull();
  });

  it("connects the visible read-only explanation to the review action", () => {
    render(<ResultNextSteps reviewHref={reviewHref} />);

    const review = screen.getByRole("link", reviewName);
    const description = screen.getByText(
      "Read-only review. Reviewing will not change your saved answers or score.",
    );
    expect(review.getAttribute("aria-describedby")).toBe(description.id);
    expect(description.id).not.toBe("");
    expect(document.getElementById(description.id)).toBe(description);
    expect(review.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps both actions in the keyboard tab order", async () => {
    const user = userEvent.setup();
    render(<ResultNextSteps reviewHref={reviewHref} />);

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("link", reviewName));
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("link", { name: "Back to practice exams" }),
    );
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole("link", reviewName));
  });

  it("hides review and its explanatory copy when no destination is available", () => {
    render(<ResultNextSteps />);

    expect(screen.queryByRole("link", reviewName)).toBeNull();
    expect(screen.queryByRole("button", reviewName)).toBeNull();
    expect(screen.queryByText(/Read-only review/)).toBeNull();
    expect(
      screen.getByText(
        "Return to practice exams when you are ready to continue learning.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to practice exams" })).toBeTruthy();
  });

  it("preserves keyboard activation of the existing callback-only variant", async () => {
    const user = userEvent.setup();
    const onReviewAnswers = vi.fn();
    render(<ResultNextSteps onReviewAnswers={onReviewAnswers} />);

    const review = screen.getByRole("button", reviewName);
    await user.tab();
    expect(document.activeElement).toBe(review);
    await user.keyboard("{Enter}");
    expect(onReviewAnswers).toHaveBeenCalledTimes(1);
    expect(review.getAttribute("type")).toBe("button");
  });

  it("prefers the native route over a callback when both are configured", () => {
    const onReviewAnswers = vi.fn();
    render(
      <ResultNextSteps reviewHref={reviewHref} onReviewAnswers={onReviewAnswers} />,
    );

    expect(screen.getByRole("link", reviewName).getAttribute("href")).toBe(reviewHref);
    expect(screen.queryByRole("button", reviewName)).toBeNull();
    expect(onReviewAnswers).not.toHaveBeenCalled();
  });

  it("gives separate mounted instances distinct accessible descriptions", () => {
    render(
      <>
        <ResultNextSteps reviewHref={reviewHref} />
        <ResultNextSteps reviewHref={reviewHref} />
      </>,
    );

    const links = screen.getAllByRole("link", reviewName);
    const ids = links.map((link) => link.getAttribute("aria-describedby"));
    expect(ids.every((id) => id !== null && id !== "")).toBe(true);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) {
      expect(document.getElementById(id ?? "")?.textContent).toContain("Read-only review");
    }
    const headings = screen.getAllByRole("heading", { name: "Next step" });
    expect(new Set(headings.map((heading) => heading.id)).size).toBe(2);
  });
});
