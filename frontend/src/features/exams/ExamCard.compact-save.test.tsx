import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExamSaveState } from "@/lib/exam-save-queue";
import ExamCard from "./ExamCard";

// Test the real ExamCard -> ExamSaveStatus wiring. Existing hook/recovery
// suites remain responsible for persistence, acknowledgements and recovery.
const mocks = vi.hoisted(() => ({ useExamAttempt: vi.fn() }));
vi.mock("@/hooks/useExamAttempt", () => ({ useExamAttempt: mocks.useExamAttempt }));
vi.mock("./ExamHeader", () => ({ default: () => <h1>Practice exam</h1> }));
vi.mock("./QuestionRenderer", () => ({
  default: () => <section aria-label="Practice question">Question content</section>,
}));
vi.mock("../questions/QuestionControls", () => ({
  default: () => <div role="group" aria-label="Answer and navigation controls">Answer actions</div>,
}));
vi.mock("./ExamSidebar", () => ({ default: () => null }));
vi.mock("./ExamRecoveryReview", () => ({ default: () => <p>Recovery review</p> }));

function makeModel() {
  const question = { id: "question-1", question_type: "short_answer", flagged_for_review: false };
  const saveState: ExamSaveState = { status: "idle", pendingCount: 0, error: null };
  return {
    ready: true, token: "test-token", questions: [question], currentQuestion: question,
    currentQuestionIndex: 0, goToQuestion: vi.fn(), loadStatus: "ready", loadError: "", retryLoading: vi.fn(),
    isEssay: false, isTextAnswer: true, validationMessage: "", submissionNotice: "", unsentDraft: "",
    currentSelected: [], isSubmitted: false, currentFeedback: undefined, textValue: "",
    questionStates: [], submittedCount: 0, allQuestionsSubmitted: false, firstUnsubmittedIndex: 0,
    isSubmitting: false, submitError: "", isFinishing: false, finishError: "",
    isFlagged: false, isSavingFlag: false, flagError: "", canToggleFlag: true,
    handleToggleFlag: vi.fn(), handleSelect: vi.fn(), handleTextChange: vi.fn(),
    handleSubmit: vi.fn(), handleFinish: vi.fn(), saveState, canRetrySave: false,
    saveErrorMessage: "", retrySave: vi.fn(), isAttemptSubmitted: false, viewResults: vi.fn(),
    isLeaving: false, canSaveAndLeave: true, handleSaveAndLeave: vi.fn(), leaveError: "",
    backToPracticeExams: vi.fn(), recoveryCopies: [], recoveryError: "", deviceCopySaved: null,
    restoreRecoveryCopy: vi.fn(), discardRecoveryCopy: vi.fn(), continueWithSavedProgress: vi.fn(),
    reloadRecovery: vi.fn(), canReviewDeviceCopy: false, reviewDeviceCopy: vi.fn(),
  };
}

let model: ReturnType<typeof makeModel>;
beforeEach(() => {
  vi.clearAllMocks();
  model = makeModel();
  mocks.useExamAttempt.mockReturnValue(model);
});
afterEach(cleanup);

describe("ExamCard compact save controls", () => {
  it("places exactly one set of save controls below the question and answer actions", () => {
    render(<ExamCard attemptId="attempt-1" />);
    const question = screen.getByRole("region", { name: "Practice question" });
    const answerActions = screen.getByRole("group", { name: "Answer and navigation controls" });
    const controls = screen.getByRole("group", { name: "Exam save controls" });
    expect(question.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(answerActions.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("group", { name: "Exam save controls" })).toHaveLength(1);
    expect(screen.queryByText("Your drafts and question position save automatically.")).not.toBeInTheDocument();
    expect(within(controls).getByRole("button", { name: "Save and leave" })).toBeEnabled();
  });

  it("keeps save/leave, retry and device-copy review wired to the existing handlers", async () => {
    const user = userEvent.setup();
    model.saveState = { status: "error", pendingCount: 1, error: new Error("Network") };
    model.saveErrorMessage = "Your latest changes are still on this page.";
    model.canRetrySave = true;
    model.canReviewDeviceCopy = true;
    render(<ExamCard attemptId="attempt-1" />);
    const controls = within(screen.getByRole("group", { name: "Exam save controls" }));
    expect(controls.getByRole("alert")).toHaveTextContent("Changes not saved");
    await user.click(controls.getByRole("button", { name: "Retry saving" }));
    await user.click(controls.getByRole("button", { name: "Review device copy" }));
    await user.click(controls.getByRole("button", { name: "Save and leave" }));
    expect(model.retrySave).toHaveBeenCalledTimes(1);
    expect(model.reviewDeviceCopy).toHaveBeenCalledTimes(1);
    expect(model.handleSaveAndLeave).toHaveBeenCalledTimes(1);
    expect(model.handleSubmit).not.toHaveBeenCalled();
    expect(model.handleFinish).not.toHaveBeenCalled();
  });

  it.each(["isSubmitting", "isFinishing", "isLeaving"] as const)(
    "keeps the save/leave action disabled while %s",
    (flag) => {
      model[flag] = true;
      render(<ExamCard attemptId="attempt-1" />);
      expect(screen.getByRole("button", {
        name: flag === "isLeaving" ? "Saving and leaving…" : "Save and leave",
      })).toBeDisabled();
    },
  );

  it("does not offer save/leave after an attempt is completed", () => {
    model.isAttemptSubmitted = true;
    render(<ExamCard attemptId="attempt-1" />);
    expect(screen.getByRole("heading", { name: "This exam is already submitted" })).toBeVisible();
    expect(screen.queryByRole("group", { name: "Exam save controls" })).not.toBeInTheDocument();
  });

  it("keeps retry feedback for pending changes on a completed attempt, without leave", () => {
    model.isAttemptSubmitted = true;
    model.saveState = { status: "error", pendingCount: 1, error: new Error("Network") };
    model.canRetrySave = true;
    render(<ExamCard attemptId="attempt-1" />);
    const controls = within(screen.getByRole("group", { name: "Exam save controls" }));
    expect(controls.getByRole("alert")).toHaveTextContent("Changes not saved");
    expect(controls.getByRole("button", { name: "Retry saving" })).toBeEnabled();
    expect(controls.queryByRole("button", { name: "Save and leave" })).not.toBeInTheDocument();
  });
});
