import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import AdminAccessDenied from "./AdminAccessDenied";

describe("AdminAccessDenied", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the 403 access denied message and link back to Practice Exams", () => {
    render(<AdminAccessDenied />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "You don't have access to this page",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText("Error 403 · Administrator role required"),
    ).toBeTruthy();

    const examsLink = screen.getByRole("link", {
      name: /Go to Practice Exams/i,
    });
    expect(examsLink.getAttribute("href")).toBe("/exams");
  });
});
