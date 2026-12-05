import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth, useDemoSession } from "./AuthProvider";
import { ApiError } from "@/lib/api-client";

const { router } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/categories",
}));

function Wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe("authentication session isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.setItem("jhep_auth_token", "first-token");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
  });

  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("does not log raw storage exceptions during logout", () => {
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("private-storage-value=secret");
    });
    try {
      act(() => { result.current.logout(); });
      expect(log).toHaveBeenCalledWith("Failed to clear sessionStorage");
      expect(JSON.stringify(log.mock.calls)).not.toContain("private-storage-value=secret");
      expect(router.replace).toHaveBeenCalledWith("/login");
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      remove.mockRestore();
      log.mockRestore();
    }
  });

  it("ignores an old session's logout and unauthorized response after account switching", () => {
    const { result } = renderHook(() => ({
      auth: useAuth(), session: useDemoSession(),
    }), { wrapper: Wrapper });
    const oldLogout = result.current.auth.logout;
    const oldHandleError = result.current.session.handleError;
    act(() => { result.current.auth.setToken("second-token"); });
    expect(result.current.auth.token).toBe("second-token");

    act(() => {
      oldLogout();
      oldHandleError(new ApiError(401, "Old session expired"));
    });
    expect(result.current.auth.token).toBe("second-token");
    expect(sessionStorage.getItem("jhep_auth_token")).toBe("second-token");
    expect(router.replace).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();

    act(() => { result.current.auth.logout(); });
    expect(result.current.auth.token).toBeNull();
    expect(sessionStorage.getItem("jhep_auth_token")).toBeNull();
    expect(router.replace).toHaveBeenCalledWith("/login");
    expect(fetch).toHaveBeenCalledWith("/api/v1/auth/logout", {
      method: "POST", headers: { Authorization: "Bearer second-token" },
    });
  });
});
