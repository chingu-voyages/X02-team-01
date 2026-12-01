import { useState } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExamQuestionMixFields from "./ExamQuestionMixFields";
import type { QuestionTypeAvailability } from "@/features/admin/exam-management/api/exam-question-mix-api";

const mocks = vi.hoisted(() => ({ availability: vi.fn() }));
vi.mock("@/features/admin/exam-management/api/exam-question-mix-api", () => ({ getQuestionTypeAvailability: mocks.availability }));
const available = {
  certification_id: "cert", category_id: "cat", multiple_choice: 10, short_answer: 3, essay: 2,
  certification_published: true, category_published: true,
};
function Harness({ categoryId = "cat", legacy = false, disabled = false }) {
  const [short, setShort] = useState("0");
  const [essay, setEssay] = useState("0");
  const [exact, setExact] = useState(!legacy);
  return <ExamQuestionMixFields token="token" certificationId="cert" categoryId={categoryId}
    total="10" shortAnswers={short} essays={essay} exact={exact} allowAutomatic={legacy}
    disabled={disabled} onExactChange={setExact} onShortAnswersChange={setShort} onEssaysChange={setEssay} />;
}
beforeEach(() => { vi.clearAllMocks(); mocks.availability.mockResolvedValue(available); });
afterEach(cleanup);

describe("question mix controls", () => {
  it("starts multiple-choice-only and recalculates without a fourth editable input", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByText("3 eligible");
    expect(screen.getByRole("status")).toHaveTextContent("10 multiple choice, 0 short answers, 0 essays");
    await user.clear(screen.getByLabelText("Short answers", { exact: true }));
    await user.type(screen.getByLabelText("Short answers", { exact: true }), "3");
    await user.clear(screen.getByLabelText("Essay questions", { exact: true }));
    await user.type(screen.getByLabelText("Essay questions", { exact: true }), "2");
    expect(screen.getByRole("status")).toHaveTextContent("5 multiple choice, 3 short answers, 2 essays");
    expect(screen.getAllByRole("spinbutton")).toHaveLength(2);
    expect(screen.getByText(/require review before final results/)).toBeVisible();
  });
  it("keeps legacy automatic selection until explicitly opted in", async () => {
    const user = userEvent.setup();
    render(<Harness legacy />);
    expect(screen.queryByLabelText("Short answers", { exact: true })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Set exact question counts" }));
    expect(screen.getByLabelText("Short answers", { exact: true })).toHaveValue(0);
  });
  it("shows actionable shortages but keeps entered draft counts", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByText("3 eligible");
    await user.clear(screen.getByLabelText("Short answers", { exact: true }));
    await user.type(screen.getByLabelText("Short answers", { exact: true }), "4");
    expect(screen.getByText(/Requested 4 short-answer; 3 eligible/)).toBeVisible();
    expect(screen.getByText(/You can save this draft/)).toBeVisible();
    expect(screen.getByLabelText("Short answers", { exact: true })).toHaveValue(4);
  });
  it("keeps errors associated with invalid fields and does not invent a remainder", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByText("3 eligible");
    const field = screen.getByLabelText("Essay questions", { exact: true });
    await user.clear(field);
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/whole number from 0 to 100/);
    expect(screen.getByText("—")).toBeVisible();
  });
  it("ignores an old category response after a newer scope is selected", async () => {
    let resolveOld!: (data: QuestionTypeAvailability) => void;
    mocks.availability.mockImplementation((_token: string, _cert: string, cat: string) => cat === "old"
      ? new Promise<QuestionTypeAvailability>((resolve) => { resolveOld = resolve; })
      : Promise.resolve({ ...available, category_id: "new", short_answer: 7 }));
    const { rerender } = render(<Harness categoryId="old" />);
    rerender(<Harness categoryId="new" />);
    await screen.findByText("7 eligible");
    await act(async () => resolveOld({ ...available, category_id: "old", short_answer: 99 }));
    expect(screen.queryByText("99 eligible")).not.toBeInTheDocument();
    expect(screen.getByText("7 eligible")).toBeVisible();
  });
  it("offers retry after a failed availability check without clearing input", async () => {
    mocks.availability.mockRejectedValueOnce(new Error("Network")).mockResolvedValue(available);
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Retry availability check" }));
    await screen.findByText("3 eligible");
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Short answers", { exact: true })).toHaveValue(0);
  });
  it("disables inputs during an in-flight save", async () => {
    render(<Harness disabled />);
    await screen.findByText("3 eligible");
    expect(screen.getByLabelText("Short answers", { exact: true })).toBeDisabled();
    expect(screen.getByLabelText("Essay questions", { exact: true })).toBeDisabled();
  });
});
