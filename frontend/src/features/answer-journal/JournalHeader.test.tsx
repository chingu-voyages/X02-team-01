import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import JournalHeader from "./JournalHeader";

afterEach(cleanup);

describe("JournalHeader", () => {
  it("renders the heading, subtitle, flag note, and triggers refresh", async () => {
    const onRefresh = vi.fn();
    const headingRef = createRef<HTMLHeadingElement>();
    const user = userEvent.setup();

    render(
      <JournalHeader
        headingRef={headingRef}
        refreshDisabled={false}
        onRefresh={onRefresh}
      />,
    );

    const heading = screen.getByRole("heading", {
      level: 1,
      name: "My Answer Journal",
    });
    expect(headingRef.current).toBe(heading);
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(
      screen.getByText(/Questions you saved from completed exams/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Saved questions are separate from flags/),
    ).toBeInTheDocument();

    const button = screen.getByRole("button", { name: "Refresh journal" });
    expect(button).toBeEnabled();
    await user.click(button);
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("disables the refresh button when refreshDisabled is true", () => {
    render(
      <JournalHeader
        headingRef={createRef<HTMLHeadingElement>()}
        refreshDisabled={true}
        onRefresh={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Refresh journal" }),
    ).toBeDisabled();
  });
});
