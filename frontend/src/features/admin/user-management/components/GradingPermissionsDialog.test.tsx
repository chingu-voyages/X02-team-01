import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AdminUserItem } from "@/features/admin/user-management/api/admin-users-api";

import GradingPermissionsDialog from "./GradingPermissionsDialog";

afterEach(cleanup);

const contributor: AdminUserItem = {
  id: "u-2",
  fullName: "Katherine Johnson",
  email: "katherine@example.com",
  role: "contributor",
  is_verified: true,
  grade_short_answers: true,
  grade_essays: false,
  created_at: "2026-01-02T00:00:00Z",
};

describe("GradingPermissionsDialog", () => {
  it("disables Save until selection changes and submits updated flags", async () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();
    const user = userEvent.setup();

    render(
      <GradingPermissionsDialog
        user={contributor}
        isSubmitting={false}
        error={null}
        onCancel={onCancel}
        onSave={onSave}
      />,
    );

    const saveBtn = screen.getByRole("button", { name: "Save permissions" });
    expect(saveBtn).toBeDisabled();

    const essaysCheckbox = screen.getByRole("checkbox", {
      name: /Grade essays/i,
    });
    await user.click(essaysCheckbox);
    expect(saveBtn).toBeEnabled();

    await user.click(saveBtn);
    expect(onSave).toHaveBeenCalledWith({
      grade_short_answers: true,
      grade_essays: true,
    });
  });

  it("renders error state and disables controls while submitting or needing refresh", () => {
    render(
      <GradingPermissionsDialog
        user={contributor}
        isSubmitting={true}
        error="Failed to save"
        needsRefresh={true}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Failed to save");
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });
});
