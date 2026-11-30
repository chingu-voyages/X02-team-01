import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import QuickActionsSection from "./QuickActionsSection";

describe("QuickActionsSection", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the three admin quick action links and filter scope note", () => {
    render(<QuickActionsSection />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Quick Actions" }),
    ).toBeTruthy();

    const createQuestionLink = screen.getByRole("link", {
      name: /Create Question/i,
    });
    expect(createQuestionLink.getAttribute("href")).toBe(
      "/admin/questions/new",
    );

    const manageExamsLink = screen.getByRole("link", {
      name: /Manage Exams/i,
    });
    expect(manageExamsLink.getAttribute("href")).toBe("/admin/practice-exams");

    const manageUsersLink = screen.getByRole("link", {
      name: /Manage Users/i,
    });
    expect(manageUsersLink.getAttribute("href")).toBe("/admin/users");

    expect(
      screen.getByText(
        /Date and exam filters apply to Completed Attempts, Participating Learners and the exam table/,
      ),
    ).toBeTruthy();
  });
});
