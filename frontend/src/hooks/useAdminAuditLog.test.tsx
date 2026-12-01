import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAdminAuditLog } from "@/lib/admin-audit-log-api";
import { ApiError } from "@/lib/api-client";
import type { AuditLogEvent, AuditLogPage } from "@/types/admin-audit-log.types";
import { useAdminAuditLog } from "./useAdminAuditLog";

vi.mock("@/lib/admin-audit-log-api", () => ({
  auditPageSize: 25,
  getAdminAuditLog: vi.fn(),
}));

const emptyPage = { items: [], total: 0, limit: 25, offset: 0, has_more: false };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAdminAuditLog).mockResolvedValue(emptyPage);
});
afterEach(() => vi.restoreAllMocks());

describe("audit log data hook", () => {
  it("doesn't refetch while users edit draft filters", async () => {
    const handler = vi.fn();
    const { result } = renderHook(() => useAdminAuditLog("token", handler));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.updateDraft("outcome", "failure"));
    expect(getAdminAuditLog).toHaveBeenCalledTimes(1);
    act(() => result.current.applyFilters());
    await waitFor(() => expect(getAdminAuditLog).toHaveBeenCalledTimes(2));
    expect(vi.mocked(getAdminAuditLog).mock.calls[1][1].outcome).toBe("failure");
  });

  it("recovers to the last valid page if a later page becomes empty", async () => {
    const event: AuditLogEvent = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      occurred_at: "2026-11-30T21:00:00Z",
      action: "question.created",
      actor_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      target_type: "question",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      outcome: "success", result_code: "completed",
    };
    const first = { ...emptyPage, items: [event], total: 27, has_more: true };
    const last = { ...emptyPage, items: [event], total: 1 };
    vi.mocked(getAdminAuditLog)
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce({ ...emptyPage, total: 1, offset: 25 })
      .mockResolvedValueOnce(last);
    const onUnauthorized = vi.fn();
    const { result } = renderHook(() => useAdminAuditLog("token", onUnauthorized));
    await waitFor(() => expect(result.current.page?.total).toBe(27));
    act(() => result.current.setPageOffset(25));
    await waitFor(() => expect(getAdminAuditLog).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.page?.total).toBe(1));
    expect(result.current.offset).toBe(0);
  });

  it("ignores an older response that resolves after filters change", async () => {
    let resolveFirst: (value: AuditLogPage) => void = () => {};
    vi.mocked(getAdminAuditLog)
      .mockImplementationOnce(() => new Promise<AuditLogPage>((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ ...emptyPage, total: 1 });
    const onUnauthorized = vi.fn();
    const { result } = renderHook(() => useAdminAuditLog("token", onUnauthorized));
    act(() => result.current.updateDraft("outcome", "failure"));
    act(() => result.current.applyFilters());
    await waitFor(() => expect(result.current.page?.total).toBe(1));
    await act(async () => resolveFirst({ ...emptyPage, total: 99 }));
    expect(result.current.page?.total).toBe(1);
    expect(getAdminAuditLog).toHaveBeenCalledTimes(2);
  });

  it("aborts replaced requests and ignores late unauthorized errors", async () => {
    let rejectFirst: (error: unknown) => void = () => {};
    vi.mocked(getAdminAuditLog)
      .mockImplementationOnce(() => new Promise<AuditLogPage>((_, reject) => { rejectFirst = reject; }))
      .mockResolvedValueOnce({ ...emptyPage, total: 3 });
    const handler = vi.fn();
    const { result } = renderHook(() => useAdminAuditLog("token", handler));
    const firstSignal = vi.mocked(getAdminAuditLog).mock.calls[0][3];
    act(() => result.current.updateDraft("actor_search", "Administrator"));
    act(() => result.current.applyFilters());
    await waitFor(() => expect(result.current.page?.total).toBe(3));
    expect(firstSignal?.aborted).toBe(true);
    await act(async () => rejectFirst(new ApiError(401, "Expired")));
    expect(handler).not.toHaveBeenCalled();
    expect(result.current.page?.total).toBe(3);
  });

  it("hides the previous session's results and aborts its request", async () => {
    let resolveNext: (page: AuditLogPage) => void = () => {};
    vi.mocked(getAdminAuditLog)
      .mockResolvedValueOnce({ ...emptyPage, total: 7 })
      .mockImplementationOnce(() => new Promise<AuditLogPage>((resolve) => { resolveNext = resolve; }));
    const handler = vi.fn();
    const { result, rerender, unmount } = renderHook(
      ({ token }) => useAdminAuditLog(token, handler), { initialProps: { token: "first" } },
    );
    await waitFor(() => expect(result.current.page?.total).toBe(7));
    rerender({ token: "second" });
    expect(result.current.page).toBeNull();
    expect(vi.mocked(getAdminAuditLog).mock.calls[0][3]?.aborted).toBe(true);
    await act(async () => resolveNext({ ...emptyPage, total: 2 }));
    expect(result.current.page?.total).toBe(2);
    const secondSignal = vi.mocked(getAdminAuditLog).mock.calls[1][3];
    unmount();
    expect(secondSignal?.aborted).toBe(true);
  });

  it("clears an exact actor selection when a new name or email is typed", async () => {
    const handler = vi.fn();
    const { result } = renderHook(() => useAdminAuditLog("token", handler));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.filterByActor("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"));
    act(() => result.current.updateDraft("actor_search", "  new@example.test  "));
    act(() => result.current.applyFilters());
    await waitFor(() => expect(result.current.applied).toMatchObject({ actor_id: "", actor_search: "new@example.test" }));
    expect(result.current.offset).toBe(0);
  });

  it("filters directly by actor while preserving applied filters, not unsaved edits", async () => {
    const onUnauthorized = vi.fn();
    const actor = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const { result } = renderHook(() => useAdminAuditLog("token", onUnauthorized));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.updateDraft("outcome", "failure"));
    act(() => result.current.applyFilters());
    await waitFor(() => expect(getAdminAuditLog).toHaveBeenCalledTimes(2));

    // Draft edits that have not been applied must not silently take effect.
    act(() => result.current.updateDraft("action", "question.created"));
    act(() => result.current.filterByActor(actor));
    await waitFor(() => expect(getAdminAuditLog).toHaveBeenCalledTimes(3));

    const [, filters, offset] = vi.mocked(getAdminAuditLog).mock.calls[2];
    expect(filters).toMatchObject({ actor_id: actor, outcome: "failure", action: "" });
    expect(offset).toBe(0);
    expect(result.current.draft).toMatchObject(filters);
    expect(result.current.validationError).toBeNull();
  });

  it("does not refetch indefinitely when an empty page is still in range", async () => {
    const onUnauthorized = vi.fn();
    vi.mocked(getAdminAuditLog)
      .mockResolvedValueOnce({ ...emptyPage, total: 26 })
      .mockResolvedValueOnce({ ...emptyPage, total: 26, offset: 25 });
    const { result } = renderHook(() => useAdminAuditLog("token", onUnauthorized));
    await waitFor(() => expect(result.current.page?.total).toBe(26));
    act(() => result.current.setPageOffset(25));
    await waitFor(() => expect(result.current.page?.offset).toBe(25));
    expect(result.current.offset).toBe(25);
    expect(getAdminAuditLog).toHaveBeenCalledTimes(2);
  });
});
