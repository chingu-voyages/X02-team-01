import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AdminQuestionDetail,
  AdminQuestionDraftEditRequest,
} from "@/features/admin/question-bank/types/admin-question-api.types";
import { getAdminQuestionCategories } from "@/features/admin/catalog/api/admin-catalog-api";
import { editManagedQuestion, getManagedQuestion } from "@/features/admin/question-bank/api/admin-question-api";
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
vi.mock("@/features/admin/catalog/api/admin-catalog-api", () => ({ getAdminQuestionCategories: vi.fn() }));
vi.mock("@/features/admin/question-bank/api/admin-question-api", () => ({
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

vi.mock("@/features/admin/question-bank/components/AdminQuestionForm", () => ({
  default: ({ initialQuestion, onSubmit }: {
    initialQuestion: AdminQuestionDetail;
    onSubmit: (draft: AdminQuestionDraftEditRequest) => Promise<string>;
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
    last_updated: "2026-11-30T00:00:00Z",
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
    await waitFor(() => expect(editQuestion).toHaveBeenCalledWith("token-a", second.question_id, payload));
    expect(editQuestion).toHaveBeenCalledTimes(1);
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
