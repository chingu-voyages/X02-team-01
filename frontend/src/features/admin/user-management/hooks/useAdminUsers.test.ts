import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/api/api-client";
import {
  changeAdminUserRole,
  getAdminUsers,
  updateGradingPermissions,
  type AdminUserItem,
} from "@/features/admin/user-management/api/admin-users-api";

import { useAdminUsers } from "./useAdminUsers";

vi.mock("@/features/admin/user-management/api/admin-users-api", () => ({
  getAdminUsers: vi.fn(),
  changeAdminUserRole: vi.fn(),
  updateGradingPermissions: vi.fn(),
}));

const sampleUser: AdminUserItem = {
  id: "u-1",
  fullName: "Alan Turing",
  email: "alan@example.com",
  role: "learner",
  is_verified: true,
  grade_short_answers: false,
  grade_essays: false,
  created_at: "2026-01-01T00:00:00Z",
};

const handleError = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdminUsers).mockResolvedValue({
    items: [sampleUser],
    total: 1,
    limit: 50,
    offset: 0,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useAdminUsers", () => {
  it("loads initial users and supports search and clearSearch", async () => {
    const { result } = renderHook(() =>
      useAdminUsers("admin-token", handleError),
    );

    await waitFor(() => expect(result.current.page?.items).toHaveLength(1));
    expect(getAdminUsers).toHaveBeenCalledWith("admin-token", "");

    act(() => {
      result.current.setQuery("  alan  ");
    });
    act(() => {
      result.current.submitSearch();
    });

    await waitFor(() =>
      expect(getAdminUsers).toHaveBeenLastCalledWith("admin-token", "alan"),
    );

    act(() => {
      result.current.clearSearch();
    });

    await waitFor(() =>
      expect(getAdminUsers).toHaveBeenLastCalledWith("admin-token", ""),
    );
    expect(result.current.query).toBe("");
  });

  it("paginates with explicit offset and limit", async () => {
    const { result } = renderHook(() =>
      useAdminUsers("admin-token", handleError),
    );
    await waitFor(() => expect(result.current.page).not.toBeNull());

    act(() => {
      result.current.goToOffset(50);
    });

    await waitFor(() =>
      expect(getAdminUsers).toHaveBeenLastCalledWith("admin-token", "", {
        limit: 50,
        offset: 50,
      }),
    );
  });

  it("executes role and grading mutations and handles 409 conflict refresh lock", async () => {
    vi.mocked(changeAdminUserRole).mockResolvedValueOnce({
      action: "promoted",
      role_before: "learner",
      role_after: "contributor",
      changed_at: "2026-01-02T00:00:00Z",
      user: { ...sampleUser, role: "contributor" },
    });
    vi.mocked(updateGradingPermissions).mockRejectedValueOnce(
      new ApiError(409, "Account state changed", null),
    );

    const { result } = renderHook(() =>
      useAdminUsers("admin-token", handleError),
    );
    await waitFor(() => expect(result.current.page).not.toBeNull());

    act(() => {
      result.current.openDialog({
        kind: "role",
        user: sampleUser,
        role: "contributor",
      });
    });

    await act(async () => {
      await result.current.submitDialogMutation();
    });

    expect(result.current.dialog).toBeNull();
    expect(result.current.success).toBe("Alan Turing is now a Contributor.");

    act(() => {
      result.current.openDialog({ kind: "grading", user: sampleUser });
    });

    await act(async () => {
      await result.current.submitDialogMutation({
        grade_short_answers: true,
        grade_essays: false,
      });
    });

    expect(result.current.needsRefresh).toBe(true);
    expect(result.current.problem).toContain("Account state changed");
  });

  it("delegates 401 errors to handleError", async () => {
    const unauthorized = new ApiError(401, "Expired");
    vi.mocked(getAdminUsers).mockRejectedValueOnce(unauthorized);

    renderHook(() => useAdminUsers("admin-token", handleError));

    await waitFor(() => expect(handleError).toHaveBeenCalledWith(unauthorized));
  });
});
