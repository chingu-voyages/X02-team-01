import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/api/api-client";
import {
  getAdministratorPromotionEligibility,
  promoteAdministrator,
  type AdministratorPromotionEligibility,
} from "@/features/admin/user-management/api/admin-promotion-api";
import type { AdminUserItem } from "@/features/admin/user-management/api/admin-users-api";

import { useAdministratorPromotion } from "./useAdministratorPromotion";

vi.mock("@/features/admin/user-management/api/admin-promotion-api", () => ({
  getAdministratorPromotionEligibility: vi.fn(),
  promoteAdministrator: vi.fn(),
}));

const contributor: AdminUserItem = {
  id: "contrib-1",
  fullName: "Test Contributor",
  email: "contrib@example.com",
  role: "contributor",
  is_verified: true,
  grade_short_answers: true,
  grade_essays: true,
  created_at: "2026-01-01T00:00:00Z",
};

const eligible: AdministratorPromotionEligibility = {
  target: contributor,
  mfa_enrolled: true,
  eligible: true,
  issues: [],
  recent_authentication: true,
  authentication_max_age_seconds: 300,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdministratorPromotionEligibility).mockResolvedValue(eligible);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useAdministratorPromotion", () => {
  it("loads eligibility, validates confirmation fields, and submits promotion", async () => {
    const onSuccess = vi.fn();
    vi.mocked(promoteAdministrator).mockResolvedValueOnce({
      user: { ...contributor, role: "administrator" },
      audit_id: "audit-1",
      action: "promoted",
      role_before: "contributor",
      role_after: "administrator",
      changed_at: "2026-01-02T00:00:00Z",
      previous_privileged_sessions_revoked: true,
    });

    const { result } = renderHook(() =>
      useAdministratorPromotion({
        token: "admin-token",
        user: contributor,
        onCancel: vi.fn(),
        onSuccess,
        onUnauthorized: vi.fn(),
      }),
    );

    await waitFor(() => expect(result.current.eligibility).toEqual(eligible));
    expect(result.current.valid).toBe(false);

    act(() => {
      result.current.setEmail("CONTRIB@example.com");
      result.current.setReason("  Team lead  ");
      result.current.setConfirmed(true);
    });

    expect(result.current.valid).toBe(true);

    await act(async () => {
      await result.current.submit();
    });

    expect(promoteAdministrator).toHaveBeenCalledWith(
      "admin-token",
      "contrib-1",
      {
        confirmation_email: "CONTRIB@example.com",
        reason: "Team lead",
        confirm: true,
      },
    );
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it("resets form inputs and increments revision on refresh", async () => {
    const { result } = renderHook(() =>
      useAdministratorPromotion({
        token: "admin-token",
        user: contributor,
        onCancel: vi.fn(),
        onSuccess: vi.fn(),
        onUnauthorized: vi.fn(),
      }),
    );

    await waitFor(() => expect(result.current.eligibility).toEqual(eligible));

    act(() => {
      result.current.setEmail("contrib@example.com");
      result.current.setReason("Reason");
      result.current.setConfirmed(true);
    });

    act(() => {
      result.current.refresh();
    });

    await waitFor(() =>
      expect(getAdministratorPromotionEligibility).toHaveBeenCalledTimes(2),
    );
    expect(result.current.email).toBe("");
    expect(result.current.reason).toBe("");
    expect(result.current.confirmed).toBe(false);
  });

  it("switches to reauthenticate state on ADMIN_PROMOTION_REAUTH_REQUIRED", async () => {
    vi.mocked(promoteAdministrator).mockRejectedValueOnce(
      new ApiError(403, "Forbidden", {
        code: "ADMIN_PROMOTION_REAUTH_REQUIRED",
        message: "Sign in again first.",
      }),
    );

    const { result } = renderHook(() =>
      useAdministratorPromotion({
        token: "admin-token",
        user: contributor,
        onCancel: vi.fn(),
        onSuccess: vi.fn(),
        onUnauthorized: vi.fn(),
      }),
    );

    await waitFor(() => expect(result.current.eligibility).toEqual(eligible));

    act(() => {
      result.current.setEmail("contrib@example.com");
      result.current.setReason("Reason");
      result.current.setConfirmed(true);
    });

    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.fresh).toBe(false);
    expect(result.current.problem).toBe("Sign in again first.");
  });
});
