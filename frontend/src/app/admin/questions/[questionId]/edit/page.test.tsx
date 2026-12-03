import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AdminQuestionDetail,
  AdminQuestionDraftEditRequest,
} from "@/types/admin-question-api.types";
import { getAdminQuestionCategories } from "@/lib/admin-catalog-api";
import { editManagedQuestion, getManagedQuestion } from "@/lib/admin-question-api";
import EditAdminQuestionPage from "./page";

const { route, session, handleError } = vi.hoisted(() => ({
  route: { questionId: "question-a" },
  session: { token: "token-a" },
  handleError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useParams: () => route }));
vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => ({ token: session.token, ready: true, handleError }),
}));
vi.mock("@/lib/admin-catalog-api", () => ({ getAdminQuestionCategories: vi.fn() }));
vi.mock("@/lib/admin-question-api", () => ({
  getManagedQuestion: vi.fn(),
  editManagedQuestion: vi.fn(),
}));

const payload: AdminQuestionDraftEditRequest = {
  category_id: "cat-1",
  difficulty: "medium",
  question_text: "Updated prompt",
  question_type: "multiple_choice",
  allows_multiple_answers: false,
  explanation: "Explanation",
  options: [
    { option_text: "Correct", is_correct: true },
    { option_text: "Incorrect", is_correct: false },
  ],
  expected_answer: null,
  rubric: null,
  max_points: null,
  criteria_markdown: null,
};

vi.mock("@/features/admin/question-bank/AdminQuestionForm", () => ({
  default: ({ initialQuestion, onSubmit }: {
    initialQuestion: AdminQuestionDetail;
    onSubmit: (draft: AdminQuestionDraftEditRequest) => Promise<AdminQuestionDetail>;
  }) => (
    <button type="button" onClick={() => void onSubmit(payload)}>
      Edit {initialQuestion.question_text}
    </button>
  ),
}));

function question(id: string, text: string): AdminQuestionDetail {
  return {
    ...payload,
    question_id: id,
    question_version_id: `${id}-version`,
    version_number: 1,
    question_text: text,
    certification_id: "cert-1",
    certification_name: "Certification",
    category_name: "Category",
    review_status: "pending",
    publication_status: "draft",
    review_note: null,
    is_flagged: false,
    created_by_id: "admin-1",
    submitted_by_id: "admin-1",
    last_updated: "2026-11-30T00:00:00.123456Z",
    options: payload.options.map((option, index) => ({
      ...option, position: index + 1,
    })),
    rubric: [],
    images: [],
  };
}

const first = question("question-a", "First question");
const second = question("question-b", "Second question");
const getQuestion = vi.mocked(getManagedQuestion);
const getCategories = vi.mocked(getAdminQuestionCategories);
const editQuestion = vi.mocked(editManagedQuestion);

beforeEach(() => {
  vi.resetAllMocks();
  route.questionId = first.question_id;
  session.token = "token-a";
  getCategories.mockResolvedValue([]);
  editQuestion.mockResolvedValue(second);
});
afterEach(cleanup);

describe("question editor request isolation", () => {
  it.each(["submitted", "in_review"] as const)(
    "does not open an editor directly for a %s question",
    async (reviewStatus) => {
      getQuestion.mockResolvedValueOnce({ ...first, review_status: reviewStatus });
      render(<EditAdminQuestionPage />);
      expect(await screen.findByText(/read-only in its current workflow state/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Edit First question" })).toBeNull();
      expect(screen.getByRole("link", { name: "Back to Question" })).toHaveAttribute(
        "href", `/admin/questions/${first.question_id}`,
      );
      expect(editQuestion).not.toHaveBeenCalled();
    },
  );
  it("hides the previous editor until the next record loads and saves the correct ID", async () => {
    let resolveSecond!: (value: AdminQuestionDetail) => void;
    const pendingSecond = new Promise<AdminQuestionDetail>((resolve) => {
      resolveSecond = resolve;
    });
    getQuestion.mockResolvedValueOnce(first).mockReturnValueOnce(pendingSecond);
    const user = userEvent.setup();
    const { rerender } = render(<EditAdminQuestionPage />);
    await screen.findByRole("button", { name: "Edit First question" });

    route.questionId = second.question_id;
    rerender(<EditAdminQuestionPage />);
    expect(screen.queryByRole("button", { name: "Edit First question" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading question editor");

    resolveSecond(second);
    await user.click(await screen.findByRole("button", { name: "Edit Second question" }));
    await waitFor(() => expect(editQuestion).toHaveBeenCalledWith(
      "token-a", second.question_id, payload,
      "question-b-version|2026-11-30T00:00:00.123456Z|pending|draft",
    ));
    expect(editQuestion).toHaveBeenCalledTimes(1);
  });

  it("does not resurrect an old editor after A to B to A navigation", async () => {
    let resolveB!: (value: AdminQuestionDetail) => void;
    let resolveA!: (value: AdminQuestionDetail) => void;
    getQuestion.mockResolvedValueOnce(first)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveB = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveA = resolve; }));
    const { rerender } = render(<EditAdminQuestionPage />);
    await screen.findByRole("button", { name: "Edit First question" });
    route.questionId = second.question_id;
    rerender(<EditAdminQuestionPage />);
    await waitFor(() => expect(getQuestion).toHaveBeenCalledTimes(2));
    route.questionId = first.question_id;
    rerender(<EditAdminQuestionPage />);
    await waitFor(() => expect(getQuestion).toHaveBeenCalledTimes(3));
    expect(screen.queryByRole("button", { name: "Edit First question" })).toBeNull();
    await act(async () => { resolveB(second); });
    expect(screen.getByRole("status")).toHaveTextContent("Loading question editor");
    await act(async () => { resolveA({ ...first, question_text: "Fresh question" }); });
    expect(await screen.findByRole("button", { name: "Edit Fresh question" })).toBeTruthy();
  });

  it("hides a previous session's question before the new session loads", async () => {
    getQuestion.mockResolvedValueOnce(first).mockImplementationOnce(() => new Promise(() => {}));
    const { rerender } = render(<EditAdminQuestionPage />);
    await screen.findByRole("button", { name: "Edit First question" });

    session.token = "token-b";
    rerender(<EditAdminQuestionPage />);
    expect(screen.queryByRole("button", { name: "Edit First question" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading question editor");
    await waitFor(() => expect(getQuestion).toHaveBeenLastCalledWith("token-b", first.question_id));
    expect(editQuestion).not.toHaveBeenCalled();
  });
});
