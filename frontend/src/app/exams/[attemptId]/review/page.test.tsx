import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import ExamReviewPage from "./page";

const { useParams, useDemoSession } = vi.hoisted(() => ({ useParams: vi.fn(), useDemoSession: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams }));
vi.mock("@/features/auth/AuthProvider", () => ({ useDemoSession }));
vi.mock("@/features/results/ExamResultsScreen", () => ({
  default: ({ attemptId, accessToken, reviewHref, legacyReviewEntry }: {
    attemptId: string;
    accessToken: string;
    reviewHref?: string;
    legacyReviewEntry?: boolean;
  }) => (
    <div
      data-testid="review-screen"
      data-attempt={attemptId}
      data-token={accessToken}
      data-review-href={reviewHref}
      data-legacy-entry={String(legacyReviewEntry)}
    />
  ),
}));
const attemptId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  useParams.mockReturnValue({ attemptId });
  useDemoSession.mockReturnValue({ ready: true, token: "test-token" });
});
afterEach(cleanup);

describe("ExamReviewPage", () => {
  it("passes the authenticated attempt to the consolidated results screen", () => {
    render(<ExamReviewPage />);
    const review = screen.getByTestId("review-screen");
    expect(review.getAttribute("data-attempt")).toBe(attemptId);
    expect(review.getAttribute("data-token")).toBe("test-token");
    expect(review.getAttribute("data-review-href")).toBe(`/exams/${attemptId}/review`);
    expect(review.getAttribute("data-legacy-entry")).toBe("true");
  });

  it("canonicalizes uppercase legacy attempt URLs before loading results", () => {
    const canonicalId = "abcdefab-cdef-4abc-8def-abcdefabcdef";
    useParams.mockReturnValue({ attemptId: canonicalId.toUpperCase() });
    render(<ExamReviewPage />);
    const review = screen.getByTestId("review-screen");
    expect(review.getAttribute("data-attempt")).toBe(canonicalId);
    expect(review.getAttribute("data-review-href")).toBe(`/exams/${canonicalId}/review`);
    expect(review.getAttribute("data-legacy-entry")).toBe("true");
  });

  it.each([{ ready: false, token: null }, { ready: true, token: null }])("does not mount private review content without a ready session", (session) => {
    useDemoSession.mockReturnValue(session);
    render(<ExamReviewPage />);
    expect(screen.getByRole("status").textContent).toBe("Checking session...");
    expect(screen.queryByTestId("review-screen")).toBeNull();
  });

  it("rejects a malformed attempt and offers a safe exit", () => {
    useParams.mockReturnValue({ attemptId: "bad-id" });
    render(<ExamReviewPage />);
    expect(screen.getByRole("alert").textContent).toBe("Invalid exam attempt ID.");
    expect(screen.getByRole("link", { name: "Back to practice exams" }).getAttribute("href")).toBe("/categories");
    expect(screen.queryByTestId("review-screen")).toBeNull();
  });
});
