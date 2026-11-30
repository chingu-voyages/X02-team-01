import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import {
  getGradingPermissions,
  getPendingManualResponses,
} from "@/lib/manual-grading-api";
import type { ManualGradeQueueResponse } from "@/types/exam-api.types";

import { useManualGradingQueue } from "./useManualGradingQueue";

const { mockHandleError } = vi.hoisted(() => ({
  mockHandleError: vi.fn(),
}));

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: vi.fn(),
}));

vi.mock("@/lib/manual-grading-api", () => ({
  getGradingPermissions: vi.fn(),
  getPendingManualResponses: vi.fn(),
}));

const sampleQueue: ManualGradeQueueResponse = {
  count: 1,
  items: [
    {
      attempt_id: "11111111-1111-4111-8111-111111111111",
      question_version_id: "22222222-2222-4222-8222-222222222222",
      response_type: "short_answer",
      learner_email: "learner@example.com",
      learner_name: "Test Learner",
      question_preview: "Explain polymorphism.",
      submitted_at: "2026-11-26T10:00:00Z",
      max_points: 2,
    },
  ],
};

function mockSession(
  role: "learner" | "contributor" | "administrator",
  ready = true,
  token: string | null = "token",
) {
  vi.mocked(useDemoSession).mockReturnValue({
    token,
    role,
    ready,
    handleError: mockHandleError,
  } as ReturnType<typeof useDemoSession>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSession("contributor");
  vi.mocked(getGradingPermissions).mockResolvedValue({
    short_answer: true,
    essay: true,
  });
  vi.mocked(getPendingManualResponses).mockResolvedValue(sampleQueue);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useManualGradingQueue", () => {
  it("loads permissions and pending queue items for reviewers", async () => {
    const { result } = renderHook(() => useManualGradingQueue());

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.permissions).toEqual({
      short_answer: true,
      essay: true,
    });
    expect(result.current.queue).toEqual(sampleQueue);
    expect(getPendingManualResponses).toHaveBeenCalledWith("token", undefined);
  });

  it("refetches filtered responses when filter changes", async () => {
    const { result } = renderHook(() => useManualGradingQueue());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    act(() => {
      result.current.setFilter("essay");
    });

    await waitFor(() =>
      expect(getPendingManualResponses).toHaveBeenLastCalledWith(
        "token",
        "essay",
      ),
    );
  });

  it("sets error state and retries cleanly on non-401 failure", async () => {
    vi.mocked(getPendingManualResponses)
      .mockRejectedValueOnce(new Error("Service unavailable"))
      .mockResolvedValueOnce(sampleQueue);

    const { result } = renderHook(() => useManualGradingQueue());

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBe("Service unavailable");

    act(() => {
      result.current.retry();
    });

    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("delegates 401 errors to handleError", async () => {
    const unauthorized = new ApiError(401, "Expired");
    vi.mocked(getGradingPermissions).mockRejectedValueOnce(unauthorized);

    renderHook(() => useManualGradingQueue());

    await waitFor(() =>
      expect(mockHandleError).toHaveBeenCalledWith(unauthorized),
    );
  });

  it("does not fetch when session is not ready or user is a learner", () => {
    mockSession("contributor", false);
    const { rerender } = renderHook(() => useManualGradingQueue());
    expect(getGradingPermissions).not.toHaveBeenCalled();

    mockSession("learner", true);
    rerender();
    expect(getGradingPermissions).not.toHaveBeenCalled();
  });
});
