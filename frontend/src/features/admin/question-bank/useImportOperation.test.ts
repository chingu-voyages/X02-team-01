import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useImportOperation } from "./useImportOperation";

describe("useImportOperation", () => {
  it("blocks a second operation before React has rendered the busy state", () => {
    const { result } = renderHook(() => useImportOperation());
    act(() => {
      expect(result.current.begin()).toBe(true);
      expect(result.current.begin()).toBe(false);
      expect(result.current.isLocked()).toBe(true);
    });
    expect(result.current.busy).toBe(true);
  });

  it("releases the lock after completion or failure", () => {
    const { result } = renderHook(() => useImportOperation());
    act(() => { result.current.begin(); });
    act(() => { result.current.finish(); });
    expect(result.current.busy).toBe(false);
    expect(result.current.isLocked()).toBe(false);
    act(() => { expect(result.current.begin()).toBe(true); });
  });

  it("rejects new work after the workflow unmounts", () => {
    const { result, unmount } = renderHook(() => useImportOperation());
    act(() => { result.current.begin(); });
    const operation = result.current;
    unmount();
    expect(operation.isActive()).toBe(false);
    operation.finish();
    expect(operation.begin()).toBe(false);
  });
});
