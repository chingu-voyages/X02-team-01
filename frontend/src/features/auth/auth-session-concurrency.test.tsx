import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth, useDemoSession } from "./AuthProvider";
import { useAuthOperation } from "./useAuthOperation";
import { ApiError } from "@/lib/api-client";

const { router } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/categories",
}));

const storageKey = "jhep_auth_token";

function Wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("authentication session transitions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
  });

  it("rejects a second sign-in completion from the old scope before React rerenders", () => {
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper });
    const complete = result.current.setToken;
    let first = false;
    let late = true;
    act(() => {
      first = complete("first-token", "/categories");
      late = complete("late-token", "/admin/questions");
    });
    expect(first).toBe(true);
    expect(late).toBe(false);
    expect(result.current.token).toBe("first-token");
    expect(sessionStorage.getItem(storageKey)).toBe("first-token");
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/categories");
  });

  it("rejects a pre-login completion after a full sign-in and logout cycle", () => {
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper });
    const abandonedSignIn = result.current.setToken;
    act(() => { result.current.setToken("first-token"); });
    act(() => { result.current.logout(); });
    expect(result.current.token).toBeNull();
    router.push.mockClear();
    let accepted = true;
    act(() => { accepted = abandonedSignIn("late-token"); });
    expect(accepted).toBe(false);
    expect(result.current.token).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("ignores an old unauthorized callback even if the token value is restored", () => {
    sessionStorage.setItem(storageKey, "first-token");
    const { result } = renderHook(() => ({ auth: useAuth(), session: useDemoSession() }), {
      wrapper: Wrapper,
    });
    const oldHandleError = result.current.session.handleError;
    act(() => { result.current.auth.logout(); });
    act(() => { result.current.auth.setToken("first-token"); });
    router.replace.mockClear();
    vi.mocked(fetch).mockClear();
    act(() => { oldHandleError(new ApiError(401, "Old session expired")); });
    expect(result.current.auth.token).toBe("first-token");
    expect(sessionStorage.getItem(storageKey)).toBe("first-token");
    expect(router.replace).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("authentication operation scope transitions", () => {
  it("keeps a single synchronous operation lock in the active scope", () => {
    const { result } = renderHook(() => useAuthOperation("first-token", true));
    const request = result.current.begin()!;
    expect(request).toBeInstanceOf(AbortController);
    expect(result.current.begin()).toBeNull();
    expect(result.current.isCurrent(request)).toBe(true);
    expect(result.current.finish(request)).toBe(true);
    expect(result.current.isLocked()).toBe(false);
  });

  it("releases the abandoned lock on a scope change without waiting for old completion", () => {
    const { result, rerender } = renderHook(
      ({ token }) => useAuthOperation(token, true),
      { initialProps: { token: "first-token" } },
    );
    const old = result.current.begin()!;
    rerender({ token: "second-token" });
    expect(old.signal.aborted).toBe(true);
    expect(result.current.isCurrent(old)).toBe(false);
    expect(result.current.isLocked()).toBe(false);
    const next = result.current.begin();
    expect(next).not.toBeNull();
    expect(result.current.finish(old)).toBe(false);
    expect(result.current.isCurrent(next!)).toBe(true);
  });

  it("does not allow a captured operation to start after its scope is replaced", () => {
    const { result, rerender } = renderHook(
      ({ token }) => useAuthOperation(token, true),
      { initialProps: { token: "first-token" } },
    );
    const previous = result.current;
    rerender({ token: "second-token" });
    expect(previous.begin()).toBeNull();
    expect(result.current.isLocked()).toBe(false);
    expect(result.current.begin()).not.toBeNull();
  });

  it("does not allow a captured operation to start after unmount", () => {
    const { result, unmount } = renderHook(() => useAuthOperation(null, true));
    const previous = result.current;
    unmount();
    expect(previous.begin()).toBeNull();
  });
});
