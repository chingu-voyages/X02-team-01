import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/api/api-client";
import {
  getJournal,
  journalPageSize,
  removeJournalEntry,
} from "@/lib/journal";
import {
  journalEntry,
  journalEntryId,
  journalPage,
} from "@/lib/journal.fixture";
import type { SavedQuestionPage } from "@/types/journal.types";

import { useAnswerJournal } from "./useAnswerJournal";

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));

vi.mock("@/features/auth/AuthProvider", () => ({
  useAuth: () => ({ logout }),
}));

vi.mock("@/lib/journal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/journal")>()),
  getJournal: vi.fn(),
  removeJournalEntry: vi.fn(),
}));

const load = vi.mocked(getJournal);
const remove = vi.mocked(removeJournalEntry);

const emptyPage: SavedQuestionPage = {
  items: [],
  total: 0,
  offset: 0,
  limit: journalPageSize,
};

beforeEach(() => {
  vi.resetAllMocks();
  load.mockResolvedValue(journalPage);
  remove.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useAnswerJournal", () => {
  it("loads the initial page and exposes success state", async () => {
    const { result } = renderHook(() => useAnswerJournal("token-1", 0));

    expect(result.current.result).toBeNull();
    expect(result.current.busy).toBe(false);

    await waitFor(() =>
      expect(result.current.result).toEqual({
        kind: "success",
        page: journalPage,
      }),
    );
    expect(load).toHaveBeenCalledWith("token-1", 0, expect.any(AbortSignal));
  });

  it("handles fetch failures and logs out on 401", async () => {
    load.mockRejectedValueOnce(new ApiError(401, "Unauthorized"));

    const { result } = renderHook(() => useAnswerJournal("expired-token", 0));

    await waitFor(() => expect(result.current.result?.kind).toBe("error"));
    expect(logout).toHaveBeenCalledOnce();
  });

  it("steps back to the last valid offset when the current page becomes empty", async () => {
    load
      .mockResolvedValueOnce({
        items: [],
        total: journalPageSize,
        offset: journalPageSize,
        limit: journalPageSize,
      })
      .mockResolvedValueOnce(journalPage);

    const { result } = renderHook(() =>
      useAnswerJournal("token-1", journalPageSize),
    );

    await waitFor(() =>
      expect(result.current.result).toEqual({
        kind: "success",
        page: journalPage,
      }),
    );
    expect(load).toHaveBeenNthCalledWith(
      2,
      "token-1",
      0,
      expect.any(AbortSignal),
    );
  });

  it("reports a retryable error if items are empty while total > 0 on offset 0", async () => {
    load.mockResolvedValueOnce({
      items: [],
      total: 3,
      offset: 0,
      limit: journalPageSize,
    });

    const { result } = renderHook(() => useAnswerJournal("token-1", 0));

    await waitFor(() =>
      expect(result.current.result).toEqual({
        kind: "error",
        message:
          "Your journal changed while loading. Please refresh to see your saved questions.",
        retryable: true,
      }),
    );
  });

  it("removes an entry, announces notice, focuses headingRef, and reloads", async () => {
    load.mockResolvedValueOnce(journalPage).mockResolvedValueOnce(emptyPage);

    const heading = document.createElement("h1");
    heading.tabIndex = -1;
    document.body.appendChild(heading);

    const { result } = renderHook(() => useAnswerJournal("token-1", 0));
    await waitFor(() => expect(result.current.result?.kind).toBe("success"));

    Object.assign(result.current.headingRef, { current: heading });

    await act(async () => {
      await result.current.remove(journalEntry);
    });

    expect(remove).toHaveBeenCalledWith(
      journalEntryId,
      "token-1",
      expect.any(AbortSignal),
    );
    expect(result.current.notice).toBe(
      `Question ${journalEntry.position} removed from your journal. Your exam and score are unchanged.`,
    );
    expect(result.current.removal).toBeNull();
    expect(document.activeElement).toBe(heading);

    heading.remove();
  });

  it("treats a 404 during removal as already removed", async () => {
    remove.mockRejectedValueOnce(new ApiError(404, "Not found"));
    load.mockResolvedValueOnce(journalPage).mockResolvedValueOnce(emptyPage);

    const { result } = renderHook(() => useAnswerJournal("token-1", 0));
    await waitFor(() => expect(result.current.result?.kind).toBe("success"));

    await act(async () => {
      await result.current.remove(journalEntry);
    });

    expect(result.current.removal).toBeNull();
    expect(result.current.notice).toContain("removed from your journal");
  });

  it("records removal errors, permits clearing removal state, and logs out on 401", async () => {
    remove
      .mockRejectedValueOnce(new Error("Network failure"))
      .mockRejectedValueOnce(new ApiError(401, "Session expired"));

    const { result } = renderHook(() => useAnswerJournal("token-1", 0));
    await waitFor(() => expect(result.current.result?.kind).toBe("success"));

    await act(async () => {
      await result.current.remove(journalEntry);
    });

    expect(result.current.removal).toEqual({
      id: journalEntryId,
      pending: false,
      error:
        "We could not confirm removal. Retry removal or cancel and refresh your journal. Your exam and score are unchanged.",
    });

    act(() => {
      result.current.clearRemoval();
    });
    expect(result.current.removal).toBeNull();

    await act(async () => {
      await result.current.remove(journalEntry);
    });

    expect(result.current.removal?.error).toBe(
      "Your session has expired. Please sign in again.",
    );
    expect(logout).toHaveBeenCalledOnce();
  });

  it("ignores refresh calls while a removal mutation is in flight", async () => {
    let resolveRemove!: () => void;
    remove.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveRemove = resolve;
        }),
    );

    const { result } = renderHook(() => useAnswerJournal("token-1", 0));
    await waitFor(() => expect(result.current.result?.kind).toBe("success"));

    let removePromise!: Promise<void>;
    act(() => {
      removePromise = result.current.remove(journalEntry);
    });

    expect(result.current.busy).toBe(true);

    act(() => {
      result.current.refresh(20);
    });

    expect(load).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRemove();
      await removePromise;
    });
  });

  it("aborts in-flight fetch on unmount", () => {
    const { unmount } = renderHook(() => useAnswerJournal("token-1", 0));
    const signal = load.mock.calls[0][2];

    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});