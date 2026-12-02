import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CompletedQuestionReviewScreen from "@/features/exam-review/CompletedQuestionReviewScreen";
import { ApiError } from "@/lib/api-client";
import { getAiFeedback } from "@/lib/ai-feedback-api";
import { getCompletedQuestionReview } from "@/lib/exam-question-review";
import { getCompletedExamReview } from "@/lib/exam-review";
import { getSavedQuestionState, saveJournalQuestion } from "@/lib/journal";
import { detail, attemptId, versionId, otherId } from "@/lib/exam-question-review.fixture";
import { savedState, unsavedState } from "@/lib/journal.fixture";

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: () => ({ logout }) }));
vi.mock("@/lib/ai-feedback-api", () => ({ getAiFeedback: vi.fn() }));
vi.mock("@/lib/exam-question-review", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/exam-question-review")>(), getCompletedQuestionReview: vi.fn() }));
vi.mock("@/lib/exam-review", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/exam-review")>(), getCompletedExamReview: vi.fn() }));
vi.mock("@/lib/journal", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/journal")>(), getSavedQuestionState: vi.fn(), saveJournalQuestion: vi.fn(), removeJournalQuestion: vi.fn() }));
const load = vi.mocked(getCompletedQuestionReview);
const loadList = vi.mocked(getCompletedExamReview);
const saved = vi.mocked(getSavedQuestionState);
const save = vi.mocked(saveJournalQuestion);
beforeEach(() => {
  vi.resetAllMocks(); load.mockResolvedValue(detail); saved.mockResolvedValue(unsavedState); save.mockResolvedValue(savedState);
  loadList.mockResolvedValue({ attempt_id: attemptId, status: "submitted", question_count: 2, questions: [
    { question_version_id: versionId, position: 1, status: "incorrect", preview: "First" },
    { question_version_id: otherId, position: 2, status: "correct", preview: "Second" },
  ] });
});
afterEach(cleanup);

describe("completed review and journal integration", () => {
  it("keeps saved short-answer review guidance-only before and after saving", async () => {
    load.mockResolvedValue({ ...detail, question_type: "short_answer", question_status: "pending_manual_grading", options: [], correct_option_ids: null,
      submitted_response: { ...detail.submitted_response!, selected_option_ids: [], text_response: "A written answer" }, grading: null });
    vi.mocked(getAiFeedback).mockResolvedValue({ state: "ready", provisional_score: 1, max_points: 2,
      strengths: "Private strength", improvements: "Add a concrete example", criteria: [{ position: 1, awarded_points: 1, max_points: 2 }] });
    const view = render(<CompletedQuestionReviewScreen attemptId={attemptId} questionVersionId={versionId} accessToken="token" />);
    await screen.findByText("Add a concrete example");
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Save question" }));
    await screen.findByRole("button", { name: "Remove saved question" });
    expect(save).toHaveBeenCalledWith(attemptId, versionId, "token", expect.any(AbortSignal));
    view.unmount();
    saved.mockResolvedValue(savedState);
    render(<CompletedQuestionReviewScreen attemptId={attemptId} questionVersionId={versionId} accessToken="token" returnToJournal journalOffset={20} />);
    expect(await screen.findByText("Add a concrete example")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to journal" })).toBeTruthy();
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
    expect(screen.queryByText("Private strength")).toBeNull();
    expect(screen.queryByText("Suggested rubric breakdown")).toBeNull();
  });
  it("offers saving only after completed review loads and preserves recorded content", async () => {
    render(<CompletedQuestionReviewScreen attemptId={attemptId} questionVersionId={versionId} accessToken="token" />);
    expect(screen.queryByRole("button", { name: "Save question" })).toBeNull();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Save question" }));
    await screen.findByRole("button", { name: "Remove saved question" });
    expect(save).toHaveBeenCalledWith(attemptId, versionId, "token", expect.any(AbortSignal));
    expect(screen.getByRole("heading", { name: detail.question_text })).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Submit Answer|Submit exam|Flag for review/i })).toBeNull();
    expect(load).toHaveBeenCalledTimes(1); expect(loadList).toHaveBeenCalledTimes(1);
  });
  it("keeps original review usable when journal state is unavailable", async () => {
    saved.mockRejectedValue(new Error("offline"));
    render(<CompletedQuestionReviewScreen attemptId={attemptId} questionVersionId={versionId} accessToken="token" />);
    await screen.findByRole("button", { name: "Check saved status" });
    expect(screen.getByRole("heading", { name: detail.question_text })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Next question" })).toBeTruthy();
  });
  it.each([403, 404, 409])("never mounts save controls when review is rejected with HTTP %s", async (code) => {
    load.mockRejectedValue(new ApiError(code, "secret"));
    render(<CompletedQuestionReviewScreen attemptId={attemptId} questionVersionId={versionId} accessToken="token" />);
    await screen.findByRole("alert");
    expect(saved).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save question" })).toBeNull();
  });
  it("preserves journal return context while browsing neighboring historical questions", async () => {
    render(<CompletedQuestionReviewScreen attemptId={attemptId} questionVersionId={versionId} accessToken="token" returnToJournal journalOffset={20} />);
    await screen.findByRole("button", { name: "Save question" });
    expect(screen.getByRole("link", { name: "Back to journal" })).toHaveAttribute("href", "/journal?offset=20");
    expect(screen.getByRole("link", { name: "Next question" })).toHaveAttribute("href", `/exams/${attemptId}/review/questions/${otherId}?from=journal&journalOffset=20`);
  });
});
