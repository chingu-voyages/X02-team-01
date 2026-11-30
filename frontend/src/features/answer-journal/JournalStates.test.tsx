import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  JournalEmptyState,
  JournalErrorState,
  JournalPagination,
} from "./JournalStates";

afterEach(cleanup);

describe("JournalErrorState", () => {
  it("shows retry button when retryable and invokes onRetry", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();

    render(
      <JournalErrorState
        message="Temporary failure"
        retryable={true}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Temporary failure");
    await user.click(
      screen.getByRole("button", { name: "Retry loading journal" }),
    );
    expect(onRetry).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("link", { name: "Go to exam history" }),
    ).toHaveAttribute("href", "/history");
  });

  it("omits retry button when retryable is false", () => {
    render(
      <JournalErrorState
        message="Session expired"
        retryable={false}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole("button", { name: "Retry loading journal" }),
    ).not.toBeInTheDocument();
  });
});

describe("JournalEmptyState", () => {
  it("renders onboarding guidance and links to /history", () => {
    render(<JournalEmptyState />);

    expect(
      screen.getByRole("heading", { name: "No saved questions yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Review completed exams" }),
    ).toHaveAttribute("href", "/history");
  });
});

describe("JournalPagination", () => {
  it("navigates forward and backward with expected offsets and boundary locks", async () => {
    const onPageChange = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(
      <JournalPagination
        offset={0}
        itemCount={20}
        total={45}
        busy={false}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenLastCalledWith(20);

    rerender(
      <JournalPagination
        offset={40}
        itemCount={5}
        total={45}
        busy={false}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onPageChange).toHaveBeenLastCalledWith(20);
  });

  it("disables both pagination buttons while busy", () => {
    render(
      <JournalPagination
        offset={20}
        itemCount={20}
        total={60}
        busy={true}
        onPageChange={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
});
