import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminPracticeExamsPage from "./page";
import type { AdminPracticeExam } from "@/features/admin/exam-management/types/admin-practice-exam-api.types";

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), handleError: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useDemoSession: () => ({
  ready: true, token: "token", role: "administrator", handleError: mocks.handleError,
}) }));
vi.mock("@/features/admin/catalog/api/admin-catalog-api", () => ({
  getAdminCertifications: async () => [{ id: "cert", name: "Science", code: "CS", passing_threshold_pct: 70, feedback_mode: "immediate", is_published: true }],
  getAdminCategories: async () => [{ id: "cat", certification_id: "cert", certification_name: "Science", name: "Core", is_published: true }],
}));
vi.mock("@/features/admin/exam-management/api/exam-question-mix-api", () => ({ getQuestionTypeAvailability: async () => ({
  certification_id: "cert", category_id: "cat", multiple_choice: 10, short_answer: 5, essay: 5,
  certification_published: true, category_published: true,
}) }));
vi.mock("@/features/admin/exam-management/api/admin-practice-exam-api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/admin/exam-management/api/admin-practice-exam-api")>(),
  getAdminPracticeExams: mocks.list, createAdminPracticeExam: mocks.create, updateAdminPracticeExam: mocks.update,
}));
const draft: AdminPracticeExam = {
  id: "exam", name: "Mixed exam", certification_id: "cert", certification_name: "Science",
  category_id: "cat", category_name: "Core", status: "draft", question_count: 10,
  readiness: { ready: true, required_question_count: 10, eligible_question_count: 20, issues: [] },
};
beforeEach(() => {
  vi.clearAllMocks(); mocks.list.mockResolvedValue([]);
  mocks.create.mockResolvedValue({ ...draft, short_answer_count: 3, essay_count: 2 });
  mocks.update.mockResolvedValue({ ...draft, short_answer_count: 2, essay_count: 1 });
});
afterEach(cleanup);

describe("JHEP-225 admin question mix wiring", () => {
  it("sends exact written counts and shows the acknowledged mix", async () => {
    const user = userEvent.setup(); render(<AdminPracticeExamsPage />);
    await user.click(await screen.findByRole("button", { name: /^New exam$/ }));
    const form = within(screen.getByRole("form", { name: "Create a practice exam" }));
    await user.type(form.getByLabelText("Exam name"), draft.name);
    await user.selectOptions(form.getByLabelText("Category", { exact: true }), "cat");
    fireEvent.change(form.getByLabelText("Short answers", { exact: true }), { target: { value: "3" } });
    fireEvent.change(form.getByLabelText("Essay questions", { exact: true }), { target: { value: "2" } });
    await user.click(form.getByRole("button", { name: "Create draft" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledExactlyOnceWith("token", {
      name: draft.name, certification_id: "cert", category_id: "cat", question_count: 10,
      short_answer_count: 3, essay_count: 2,
    }));
    expect(await screen.findByText("5 multiple choice, 3 short answers, 2 essays")).toBeVisible();
  });

  it("prevents over-allocation without losing the admin's entered counts", async () => {
    const user = userEvent.setup(); render(<AdminPracticeExamsPage />);
    await user.click(await screen.findByRole("button", { name: /^New exam$/ }));
    const form = within(screen.getByRole("form", { name: "Create a practice exam" }));
    await user.type(form.getByLabelText("Exam name"), draft.name);
    await user.selectOptions(form.getByLabelText("Category", { exact: true }), "cat");
    const short = form.getByLabelText("Short answers", { exact: true });
    fireEvent.change(short, { target: { value: "9" } });
    fireEvent.change(form.getByLabelText("Essay questions", { exact: true }), { target: { value: "2" } });
    await user.click(form.getByRole("button", { name: "Create draft" }));
    expect(mocks.create).not.toHaveBeenCalled();
    expect(short).toHaveValue(9);
    expect(short).toHaveFocus();
    expect(form.getByRole("alert")).toHaveTextContent("exceeding 10");
  });

  it("requires opt-in when converting a legacy exam and restores stored custom values", async () => {
    mocks.list.mockResolvedValue([draft]);
    const user = userEvent.setup(); render(<AdminPracticeExamsPage />);
    await user.click(await screen.findByRole("button", { name: /^Edit exam$/ }));
    const form = within(screen.getByRole("form", { name: "Edit practice exam" }));
    expect(form.queryByLabelText("Short answers", { exact: true })).toBeNull();
    await user.click(form.getByRole("checkbox", { name: "Set exact question counts" }));
    fireEvent.change(form.getByLabelText("Short answers", { exact: true }), { target: { value: "2" } });
    fireEvent.change(form.getByLabelText("Essay questions", { exact: true }), { target: { value: "1" } });
    await user.click(form.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledExactlyOnceWith("token", "exam", {
      name: draft.name, certification_id: "cert", category_id: "cat", question_count: 10,
      short_answer_count: 2, essay_count: 1,
    }));
    await user.click(await screen.findByRole("button", { name: /^Edit exam$/ }));
    expect(screen.getByLabelText("Short answers", { exact: true })).toHaveValue(2);
    expect(screen.getByLabelText("Essay questions", { exact: true })).toHaveValue(1);
  });
});
