import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AuditLogFilters from "./AuditLogFilters";
import type { AuditLogFiltersValue } from "@/types/admin-audit-log.types";

const emptyDraft: AuditLogFiltersValue = {
  date_from: "",
  date_to: "",
  outcome: "",
  action: "",
  actor_id: "",
  actor_search: "",
};

describe("AuditLogFilters", () => {
  it("starts collapsed on mobile and toggles the filter panel open and closed", () => {
    const onApply = vi.fn();

    render(
      <AuditLogFilters
        draft={emptyDraft}
        error={null}
        onChange={vi.fn()}
        onApply={onApply}
        onClear={vi.fn()}
      />,
    );

    const toggleButton = screen.getByRole("button", { name: /^Filters/ });
    const panelId = toggleButton.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();

    const panel = document.getElementById(panelId!);
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveClass("hidden");

    // Expand on mobile toggle click
    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveClass("hidden");

    // Submitting applies filters and collapses the mobile drawer again
    fireEvent.submit(
      screen.getByRole("form", { name: "Audit log filters" }),
    );
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveClass("hidden");
  });

  it("displays the active filter count badge and mobile clear button when filters are set", () => {
    const onClear = vi.fn();

    const { rerender } = render(
      <AuditLogFilters
        draft={emptyDraft}
        error={null}
        onChange={vi.fn()}
        onApply={vi.fn()}
        onClear={onClear}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Filters" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Clear" }),
    ).not.toBeInTheDocument();

    rerender(
      <AuditLogFilters
        draft={{
          ...emptyDraft,
          date_from: "2026-12-01",
          outcome: "failure",
          actor_search: "admin@example.com",
        }}
        error={null}
        onChange={vi.fn()}
        onApply={vi.fn()}
        onClear={onClear}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Filters (3 active)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("3 active")).toBeInTheDocument();

    const mobileClearButton = screen.getByRole("button", { name: "Clear" });
    fireEvent.click(mobileClearButton);
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("forces the filter panel open and shows an alert when a validation error is present", () => {
    render(
      <AuditLogFilters
        draft={emptyDraft}
        error="To date must be on or after From date."
        onChange={vi.fn()}
        onApply={vi.fn()}
        onClear={vi.fn()}
      />,
    );

    const toggleButton = screen.getByRole("button", { name: /^Filters/ });
    const panel = document.getElementById(
      toggleButton.getAttribute("aria-controls")!,
    );

    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveClass("hidden");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "To date must be on or after From date.",
    );
  });
});