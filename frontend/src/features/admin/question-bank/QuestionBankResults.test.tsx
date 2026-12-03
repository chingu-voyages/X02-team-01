import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import QuestionBankResults from "./QuestionBankResults";
import type { AdminQuestionBankItem } from "@/types/admin-question-api.types";

const baseItem: AdminQuestionBankItem = {
  question_id: "33333333-3333-4333-8333-333333333333",
  question_version_id: "44444444-4444-4444-8444-444444444444",
  version_number: 1,
  question_preview: "What is least privilege?",
  certification_id: "cert-1",
  certification_name: "AWS Security",
  category_id: "cat-1",
  category_name: "IAM",
  difficulty: "easy",
  question_type: "multiple_choice",
  review_status: "submitted",
  publication_status: "draft",
  is_flagged: false,
  has_image: false,
  created_by_id: "user-1",
  last_updated: "2026-11-18T12:00:00Z",
};

describe("QuestionBankResults", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders status badges and hides Edit for submitted questions", () => {
    render(
      <QuestionBankResults
        items={[baseItem]}
        totalCount={1}
        page={1}
        pageSize={50}
        onPageChange={vi.fn()}
        role="administrator"
        userId="user-1"
        hasFilters={false}
        onClearFilters={vi.fn()}
      />,
    );

    expect(screen.getByText("Q-33333333")).toBeTruthy();
    expect(screen.getByText("Submitted")).toBeTruthy();
    expect(screen.getByRole("link", { name: "View Q-33333333" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Edit Q-33333333" })).toBeNull();
  });

  it.each(["administrator", "contributor"] as const)("shows returned questions for %s", (role) => {
    render(
      <QuestionBankResults
        items={[{ ...baseItem, review_status: "pending", changes_requested: true }]}
        totalCount={1}
        page={1}
        pageSize={50}
        onPageChange={vi.fn()}
        role={role}
        userId="user-1"
        hasFilters={false}
        onClearFilters={vi.fn()}
      />,
    );
    expect(screen.getByText("Changes Requested")).toBeVisible();
    expect(screen.queryByText("Draft", { exact: true })).toBeNull();
    expect(screen.getByRole("link", { name: "Edit Q-33333333" })).toBeVisible();
  });

  it("keeps question actions and pagination at a 44px minimum touch target", () => {
    render(
      <QuestionBankResults
        items={[{ ...baseItem, review_status: "pending" }]}
        totalCount={51}
        page={1}
        pageSize={50}
        onPageChange={vi.fn()}
        role="administrator"
        userId="user-1"
        hasFilters={false}
        onClearFilters={vi.fn()}
      />,
    );

    expect(screen.getByRole("link", { name: "View Q-33333333" })).toHaveClass("min-h-11");
    expect(screen.getByRole("link", { name: "Edit Q-33333333" })).toHaveClass("min-h-11");
    for (const name of ["Previous page", "Next page"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("min-h-11", "min-w-11");
    }
  });

  it("renders empty state with reset action when filters are active", async () => {
    const user = userEvent.setup();
    const onClearFilters = vi.fn();

    render(
      <QuestionBankResults
        items={[]}
        totalCount={0}
        page={1}
        pageSize={50}
        onPageChange={vi.fn()}
        role="administrator"
        userId="user-1"
        hasFilters
        onClearFilters={onClearFilters}
      />,
    );

    expect(
      screen.getByText("No questions match the current filters"),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Clear search and filters" }),
    );
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });
});