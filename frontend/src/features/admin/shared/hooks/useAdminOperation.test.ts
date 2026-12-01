import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useAdminOperation } from "./useAdminOperation";

describe("useAdminOperation", () => {
  it("rejects concurrent operations synchronously", () => {
    const { result } = renderHook(() => useAdminOperation());
    expect(result.current.begin()).toBe(true);
    expect(result.current.isLocked()).toBe(true);
    expect(result.current.begin()).toBe(false);
    result.current.finish();
    expect(result.current.isLocked()).toBe(false);
    expect(result.current.begin()).toBe(true);
  });

  it("keeps the guard stable across renders", () => {
    const { result, rerender } = renderHook(() => useAdminOperation());
    const guard = result.current;
    guard.begin();
    rerender();
    expect(result.current).toBe(guard);
    expect(result.current.begin()).toBe(false);
  });

  it("rejects operations after the owning session unmounts", () => {
    const { result, unmount } = renderHook(() => useAdminOperation());
    const guard = result.current;
    guard.begin();
    unmount();
    guard.finish();
    expect(guard.isActive()).toBe(false);
    expect(guard.begin()).toBe(false);
  });
});
