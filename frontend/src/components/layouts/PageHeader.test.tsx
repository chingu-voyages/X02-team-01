import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import PageHeader from "./PageHeader";

afterEach(cleanup);

describe("PageHeader", () => {
  it("renders title, optional status, stepLabel, subtitle, note, and action", () => {
    const headingRef = createRef<HTMLHeadingElement>();

    render(
      <PageHeader
        headingRef={headingRef}
        stepLabel="Step 2"
        title="My Answer Journal"
        status="Active"
        subtitle="Primary description"
        note="Secondary note"
        action={<button type="button">Refresh</button>}
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("My Answer Journal");
    expect(heading).toHaveTextContent("· Active");
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(headingRef.current).toBe(heading);
    expect(screen.getByText("Step 2")).toBeInTheDocument();
    expect(screen.getByText("Primary description")).toBeInTheDocument();
    expect(screen.getByText("Secondary note")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
  });

  it("omits tabIndex when headingRef is not provided", () => {
    render(<PageHeader title="My History" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "My History" }),
    ).not.toHaveAttribute("tabindex");
  });
});