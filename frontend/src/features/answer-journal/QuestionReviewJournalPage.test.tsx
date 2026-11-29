import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import QuestionReviewPage from "@/app/exams/[attemptId]/review/questions/[questionVersionId]/page";
import { journalAttemptId, journalVersionId } from "@/lib/journal.fixture";

const { search, session } = vi.hoisted(() => ({ search: vi.fn(), session: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: search, useParams: () => ({ attemptId: journalAttemptId, questionVersionId: journalVersionId }) }));
vi.mock("@/features/auth/AuthProvider", () => ({ useDemoSession: session }));
vi.mock("@/features/exam-review/CompletedQuestionReviewScreen", () => ({
  default: ({ returnToJournal, journalOffset }: { returnToJournal: boolean; journalOffset: number }) => <div data-testid="review" data-journal={String(returnToJournal)} data-offset={journalOffset} />,
}));
beforeEach(() => { vi.clearAllMocks(); session.mockReturnValue({ ready: true, token: "token" }); search.mockReturnValue(new URLSearchParams()); });
afterEach(cleanup);

describe("journal review route context", () => {
  it("does not change ordinary question-review navigation", () => {
    render(<QuestionReviewPage />);
    expect(screen.getByTestId("review")).toHaveAttribute("data-journal", "false");
  });
  it("uses a fixed return destination and a validated page offset", () => {
    search.mockReturnValue(new URLSearchParams("from=journal&journalOffset=20"));
    render(<QuestionReviewPage />);
    expect(screen.getByTestId("review")).toHaveAttribute("data-journal", "true");
    expect(screen.getByTestId("review")).toHaveAttribute("data-offset", "20");
  });
  it("ignores arbitrary return URLs", () => {
    search.mockReturnValue(new URLSearchParams("from=https://evil.test&journalOffset=-1"));
    render(<QuestionReviewPage />);
    expect(screen.getByTestId("review")).toHaveAttribute("data-journal", "false");
    expect(screen.getByTestId("review")).toHaveAttribute("data-offset", "0");
  });
});
