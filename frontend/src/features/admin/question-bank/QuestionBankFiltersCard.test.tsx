import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import QuestionBankFiltersCard from "./QuestionBankFiltersCard";

describe("QuestionBankFiltersCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders search input, active filter badge, and invokes callbacks", async () => {
    const user = userEvent.setup();
    const onSearchInputChange = vi.fn();
    const onUpdateFilter = vi.fn();
    const onClearFilters = vi.fn();

    render(
      <QuestionBankFiltersCard
        filters={{
          certification: "all",
          category: "all",
          questionType: "all",
          difficulty: "hard",
          workflow: "all",
          media: "all",
        }}
        searchInput=""
        filtersOpen
        activeFiltersCount={1}
        hasFilters
        certifications={[]}
        visibleCategories={[]}
        catalogLoaded
        catalogLoading={false}
        catalogError={null}
        onSearchInputChange={onSearchInputChange}
        onToggleFiltersOpen={vi.fn()}
        onUpdateFilter={onUpdateFilter}
        onClearFilters={onClearFilters}
        onRetryCatalog={vi.fn()}
      />,
    );

    expect(screen.getByText("1 active")).toBeTruthy();

    await user.type(screen.getByRole("searchbox"), "IAM");
    expect(onSearchInputChange).toHaveBeenCalledTimes(3);

    await user.selectOptions(screen.getByLabelText("Workflow status"), "submitted");
    expect(onUpdateFilter).toHaveBeenCalledWith("workflow", "submitted");

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });
});