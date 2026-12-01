import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ExamResultsPage from "@/app/exams/[attemptId]/results/page";
import ExamResultsScreen from "./ExamResultsScreen";
import { ApiError } from "@/shared/api/api-client";
import { getExamResults } from "@/lib/exam-results";
import type { ExamResultsResponse } from "@/types/exam-api.types";

const { logout, useParams, useDemoSession } = vi.hoisted(() => ({
  logout: vi.fn(),
  useParams: vi.fn(),
  useDemoSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useParams }));
vi.mock("@/features/auth/AuthProvider", () => ({
  useAuth: () => ({ logout }),
  useDemoSession,
}));
vi.mock("@/lib/exam-results", () => ({ getExamResults: vi.fn() }));

// Page + screen + real result components are integrated here. The HTTP API is
// deliberately mocked; PostgreSQL and real-browser tests are separate gates.
const load = vi.mocked(getExamResults);
const attemptId = "11111111-1111-4111-8111-111111111111";
const otherAttemptId = "22222222-2222-4222-8222-222222222222";
const reviewHref = `/exams/${attemptId}/review`;
const reviewName = { name: "Review Answers", exact: true };
const response: ExamResultsResponse = {
  attempt_id: attemptId,
  status: "submitted",
  correct_count: 1,
  incorrect_count: 1,
  score_percent: 50,
  passing_score_percent: 70,
  passed: false,
  grading_complete: true,
};

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function expectNoReview() {
  expect(screen.queryByRole("link", reviewName)).toBeNull();
  expect(screen.queryByRole("button", reviewName)).toBeNull();
}

beforeEach(() => {
  vi.resetAllMocks();
  useParams.mockReturnValue({ attemptId });
  useDemoSession.mockReturnValue({ ready: true, token: "owner-token" });
});

afterEach(cleanup);

describe("JHEP-73 results-to-review integration", () => {
  it.each([
    { label: "passed", passed: true, score: 100, gradingComplete: true },
    { label: "not passed", passed: false, score: 50, gradingComplete: true },
    { label: "pending grading", passed: null, score: 50, gradingComplete: false },
  ])("offers the same-attempt route for $label results", async (scenario) => {
    load.mockResolvedValueOnce({
      ...response,
      passed: scenario.passed,
      score_percent: scenario.score,
      grading_complete: scenario.gradingComplete,
      pending_manual_grading_count: scenario.gradingComplete ? 0 : 1,
    });
    render(<ExamResultsPage />);

    expectNoReview();
    const link = await screen.findByRole("link", reviewName);
    expect(link.getAttribute("href")).toBe(reviewHref);
    expect(load).toHaveBeenCalledWith(attemptId, "owner-token");
    expect(screen.getAllByRole("link", reviewName)).toHaveLength(1);
    if (!scenario.gradingComplete) {
      expect(screen.getByText("Provisional score: 50% (not final)")).toBeTruthy();
      expect(screen.queryByText("Pass")).toBeNull();
      expect(screen.queryByText("Fail")).toBeNull();
    }
  });

  it("does not offer review until the results request has completed", async () => {
    const pending = deferred<ExamResultsResponse>();
    load.mockReturnValueOnce(pending.promise);
    render(<ExamResultsPage />);

    expect(screen.getByRole("status").textContent).toBe("Loading exam results...");
    expectNoReview();
    await act(async () => pending.resolve(response));
    expect(screen.getByRole("link", reviewName).getAttribute("href")).toBe(reviewHref);
  });

  it.each([403, 404, 409, 500])(
    "does not offer review after results return HTTP %i",
    async (status) => {
      load.mockRejectedValueOnce(new ApiError(status, "Results unavailable"));
      render(<ExamResultsPage />);

      expect((await screen.findByRole("alert")).textContent).toBe("Results unavailable");
      expectNoReview();
    },
  );

  it("clears a rejected session without displaying a review action", async () => {
    load.mockRejectedValueOnce(new ApiError(401, "Unauthorized"));
    render(<ExamResultsPage />);

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expectNoReview();
  });

  it("rejects an unfinished payload even if an API incorrectly returns HTTP 200", async () => {
    // Deliberately malformed network data, outside the declared success type.
    const unfinished = { ...response, status: "in_progress" } as unknown as ExamResultsResponse;
    load.mockResolvedValueOnce(unfinished);
    render(<ExamResultsPage />);

    expect((await screen.findByRole("alert")).textContent).toBe("Unexpected exam result received.");
    expectNoReview();
    expect(screen.queryByRole("heading", { name: "Practice exam complete" })).toBeNull();
  });

  it("rejects results belonging to a different attempt", async () => {
    load.mockResolvedValueOnce({ ...response, attempt_id: otherAttemptId });
    render(<ExamResultsPage />);

    expect((await screen.findByRole("alert")).textContent).toBe("Unexpected exam result received.");
    expectNoReview();
  });

  it.each([undefined, "", "not-a-uuid", `${attemptId}\n`])(
    "does not request results for invalid route attempt %j",
    (invalidAttemptId) => {
      useParams.mockReturnValue({ attemptId: invalidAttemptId });
      render(<ExamResultsPage />);

      expect(screen.getByRole("alert").textContent).toBe("Invalid exam attempt ID.");
      expect(load).not.toHaveBeenCalled();
      expectNoReview();
    },
  );

  it.each([
    { ready: false, token: "owner-token" },
    { ready: true, token: null },
  ])("waits for an authorized session: %j", (session) => {
    useDemoSession.mockReturnValue(session);
    render(<ExamResultsPage />);

    expect(screen.getByRole("status").textContent).toBe("Checking session...");
    expect(load).not.toHaveBeenCalled();
    expectNoReview();
  });

  it.each([undefined, `/exams/${otherAttemptId}/review`])(
    "retains results but omits unavailable or mismatched destination %j",
    async (destination) => {
      load.mockResolvedValueOnce(response);
      render(
        <ExamResultsScreen
          attemptId={attemptId}
          accessToken="owner-token"
          reviewHref={destination}
        />,
      );

      expect(await screen.findByRole("heading", { name: "Practice exam complete" })).toBeTruthy();
      expectNoReview();
      expect(screen.getByRole("link", { name: "Back to practice exams" })).toBeTruthy();
    },
  );

  it("restores the correct entry after retrying a transient results failure", async () => {
    const user = userEvent.setup();
    load.mockRejectedValueOnce(new Error("Network failure")).mockResolvedValueOnce(response);
    render(<ExamResultsPage />);

    await screen.findByRole("alert");
    expectNoReview();
    await user.click(screen.getByRole("button", { name: "Retry loading results" }));
    expect((await screen.findByRole("link", reviewName)).getAttribute("href")).toBe(reviewHref);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("normalizes a valid uppercase UUID on a direct results visit", async () => {
    const canonicalId = "abcdefab-cdef-4abc-8def-abcdefabcdef";
    useParams.mockReturnValue({ attemptId: canonicalId.toUpperCase() });
    load.mockResolvedValueOnce({ ...response, attempt_id: canonicalId });
    render(<ExamResultsPage />);

    expect(load).toHaveBeenCalledWith(canonicalId, "owner-token");
    expect((await screen.findByRole("link", reviewName)).getAttribute("href")).toBe(
      `/exams/${canonicalId}/review`,
    );
  });

  it("resolves the entry from the URL on a fresh mount, without navigation state", async () => {
    const saved = structuredClone(response);
    load.mockResolvedValue(response);
    const firstVisit = render(<ExamResultsPage />);
    expect((await screen.findByRole("link", reviewName)).getAttribute("href")).toBe(reviewHref);

    firstVisit.unmount();
    render(<ExamResultsPage />);
    expect((await screen.findByRole("link", reviewName)).getAttribute("href")).toBe(reviewHref);
    expect(load).toHaveBeenCalledTimes(2);
    expect(response).toEqual(saved);
  });

  it("discards a late result after navigation to another attempt", async () => {
    const oldRequest = deferred<ExamResultsResponse>();
    const currentRequest = deferred<ExamResultsResponse>();
    load.mockReturnValueOnce(oldRequest.promise).mockReturnValueOnce(currentRequest.promise);
    const view = render(
      <ExamResultsScreen attemptId={attemptId} accessToken="owner-token" reviewHref={reviewHref} />,
    );
    const currentHref = `/exams/${otherAttemptId}/review`;
    view.rerender(
      <ExamResultsScreen attemptId={otherAttemptId} accessToken="owner-token" reviewHref={currentHref} />,
    );

    await act(async () => oldRequest.resolve(response));
    expectNoReview();
    expect(screen.getByRole("status").textContent).toBe("Loading exam results...");
    await act(async () => currentRequest.resolve({ ...response, attempt_id: otherAttemptId }));
    expect(screen.getByRole("link", reviewName).getAttribute("href")).toBe(currentHref);
  });

  it("does not log out the new session when an old request later returns 401", async () => {
    const oldRequest = deferred<ExamResultsResponse>();
    load.mockReturnValueOnce(oldRequest.promise).mockResolvedValueOnce(response);
    const view = render(
      <ExamResultsScreen attemptId={attemptId} accessToken="old-token" reviewHref={reviewHref} />,
    );
    view.rerender(
      <ExamResultsScreen attemptId={attemptId} accessToken="new-token" reviewHref={reviewHref} />,
    );

    expect((await screen.findByRole("link", reviewName)).getAttribute("href")).toBe(reviewHref);
    await act(async () => oldRequest.reject(new ApiError(401, "Old session expired")));
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("link", reviewName).getAttribute("href")).toBe(reviewHref);
  });
});
