import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAiFeedback } from "@/lib/ai-feedback-api";
import { ApiError } from "@/lib/api-client";
import AiFeedbackPanel from "./AiFeedbackPanel";
import type { AiFeedback } from "./feedback-contract";

vi.mock("@/lib/ai-feedback-api", () => ({ getAiFeedback: vi.fn() }));
const load = vi.mocked(getAiFeedback);
const props = { audience: "learner" as const, attemptId: "attempt", questionId: "question", token: "session" };
const ready: AiFeedback = { state: "ready", provisional_score: 1, max_points: 2, strengths: "Good start", improvements: "Add detail" };

beforeEach(() => { load.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("AiFeedbackPanel", () => {
  it("shows provisional score as context, not a grade or form", async () => {
    load.mockResolvedValue(ready);
    render(<AiFeedbackPanel {...props} />);
    expect(await screen.findByText("Suggested score: 1 / 2")).toBeTruthy();
    expect(screen.getByText("Good start")).toBeTruthy();
    expect(screen.getByText("Add detail")).toBeTruthy();
    expect(screen.getByText(/Only an authorized reviewer/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it.each([0, 1, 2])("shows a neutral provisional score of %s without learner rubric details", async (score) => {
    load.mockResolvedValue({ ...ready, provisional_score: score, criteria: [{ position: 1, awarded_points: score, max_points: 2 }] });
    render(<AiFeedbackPanel {...props} rubric={[{ position: 1, name: "Private criterion", points: 2 }]} />);
    const scoreText = await screen.findByText(`Suggested score: ${score} / 2`);
    expect(scoreText.classList.contains("text-brand-primary")).toBe(true);
    expect(screen.getByText("Provisional")).toBeTruthy();
    expect(screen.getByText("Not an official grade")).toBeTruthy();
    expect(screen.getByText("Personalized learning guidance")).toBeTruthy();
    expect(screen.queryByText("Suggested rubric breakdown")).toBeNull();
    expect(screen.queryByText("Private criterion")).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("renders no AI panel after a not-submitted response", async () => {
    load.mockResolvedValue({ state: "not_submitted" });
    const view = render(<AiFeedbackPanel {...props} />);
    await waitFor(() => expect(view.container.textContent).toBe(""));
    expect(load).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["deferred", "Feedback deferred"],
    ["unavailable", "Manual review"],
  ] as const)("displays clear %s guidance without a score", async (state, heading) => {
    load.mockResolvedValue({ state });
    render(<AiFeedbackPanel {...props} />);
    expect(await screen.findByRole("heading", { name: heading })).toBeTruthy();
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
    expect(screen.getByText(/Only an authorized reviewer/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("renders feedback as text rather than HTML", async () => {
    load.mockResolvedValue({ ...ready, strengths: "<img src=x onerror=alert(1)>" });
    const view = render(<AiFeedbackPanel {...props} />);
    expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(view.container.querySelector("img")).toBeNull();
  });
  it.each(["deferred", "unavailable"] as const)("stops polling on %s", async (state) => {
    vi.useFakeTimers();
    load.mockResolvedValue({ state });
    render(<AiFeedbackPanel {...props} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
  });
  it("bounds pending polling and offers a read-only refresh", async () => {
    vi.useFakeTimers();
    load.mockResolvedValue({ state: "pending" });
    render(<AiFeedbackPanel {...props} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(load).toHaveBeenCalledTimes(6);
    expect(screen.getByRole("button", { name: "Check feedback again" })).toBeTruthy();
  });
  it("polls sequentially until feedback is ready", async () => {
    vi.useFakeTimers();
    load.mockResolvedValueOnce({ state: "processing" }).mockResolvedValueOnce(ready);
    render(<AiFeedbackPanel {...props} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Suggested score: 1 / 2")).toBeTruthy();
  });
  it("does not expose server errors or retry denied access", async () => {
    load.mockRejectedValue(new ApiError(403, "private detail"));
    const view = render(<AiFeedbackPanel {...props} />);
    await waitFor(() => expect(view.container.textContent).toBe(""));
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("hides old feedback on question/session change and discards late results", async () => {
    let resolveOld!: (value: AiFeedback) => void;
    load.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    load.mockResolvedValueOnce({ state: "deferred" });
    const view = render(<AiFeedbackPanel {...props} />);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    view.rerender(<AiFeedbackPanel {...props} token="different" questionId="next" />);
    await screen.findByText(/Feedback becomes available/);
    await act(async () => resolveOld(ready));
    expect(load.mock.calls[0][4].aborted).toBe(true);
    expect(screen.queryByText("Good start")).toBeNull();
  });
  it("shows a reviewer-only breakdown without filling any grade field", async () => {
    load.mockResolvedValue({ ...ready, criteria: [{ position: 1, awarded_points: 1, max_points: 2 }] });
    render(<AiFeedbackPanel {...props} audience="reviewer" rubric={[{ position: 1, name: "Accuracy", points: 2 }]} />);
    expect(await screen.findByText("Accuracy")).toBeTruthy();
    expect(screen.getByText("Review assistance")).toBeTruthy();
    expect(screen.getByText("Not an official grade")).toBeTruthy();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
