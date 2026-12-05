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
  it.each(["learner", "reviewer"] as const)("shows only improvements to %s even with private fields present", async (audience) => {
    load.mockResolvedValue({ ...ready, criteria: [{ position: 1, awarded_points: 1, max_points: 2 }] });
    render(<AiFeedbackPanel {...props} audience={audience} />);
    expect(await screen.findByText("Add detail")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "How to improve" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "What they did well" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Suggested improvements" })).toBeNull();
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
    expect(screen.queryByText("Good start")).toBeNull();
    expect(screen.queryByText("Suggested rubric breakdown")).toBeNull();
    expect(screen.getByText(/Only an authorized reviewer/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it.each([0, 1, 2])("shows a neutral administrator-only provisional score of %s", async (score) => {
    load.mockResolvedValue({ ...ready, provisional_score: score, criteria: [{ position: 1, awarded_points: score, max_points: 2 }] });
    render(<AiFeedbackPanel {...props} audience="administrator" rubric={[{ position: 1, name: "Private criterion", points: 2 }]} />);
    const scoreText = await screen.findByText(`Suggested score: ${score} / 2`);
    expect(scoreText.classList.contains("text-brand-primary")).toBe(true);
    expect(screen.getByText("Not Final")).toBeTruthy();
    expect(screen.getByText("Not an official grade")).toBeTruthy();
    expect(screen.getByText("Review assistance")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What they did well" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Suggested improvements" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "How to improve" })).toBeNull();
    expect(screen.getByText("Good start")).toBeTruthy();
    expect(screen.getByText("Add detail")).toBeTruthy();
    expect(screen.getByText("Suggested rubric breakdown")).toBeTruthy();
    expect(screen.getByText("Private criterion")).toBeTruthy();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("provides neutral guidance when no improvements were returned", async () => {
    load.mockResolvedValue({ state: "ready", improvements: "" });
    render(<AiFeedbackPanel {...props} />);
    expect(await screen.findByText("No specific improvements suggested.")).toBeTruthy();
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
  });
  it("immediately clears administrator feedback when the audience changes", async () => {
    load.mockResolvedValueOnce(ready).mockResolvedValueOnce({ state: "ready", improvements: "Add detail" });
    const view = render(<AiFeedbackPanel {...props} audience="administrator" />);
    await screen.findByText("Suggested score: 1 / 2");
    view.rerender(<AiFeedbackPanel {...props} audience="reviewer" />);
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
    expect(await screen.findByText("Add detail")).toBeTruthy();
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
    load.mockResolvedValue({ ...ready, improvements: "<img src=x onerror=alert(1)>" });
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
  it("moves from pending to processing to ready without a manual-review flash", async () => {
    vi.useFakeTimers();
    load.mockResolvedValueOnce({ state: "pending" })
      .mockResolvedValueOnce({ state: "processing" })
      .mockResolvedValueOnce(ready);
    render(<AiFeedbackPanel {...props} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole("heading", { name: "Awaiting evaluation" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Manual review" })).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("heading", { name: "Generating feedback" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Manual review" })).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText("Add detail")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Manual review" })).toBeNull();
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(load).toHaveBeenCalledTimes(3);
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
    expect(screen.queryByText("Add detail")).toBeNull();
  });
  it("shows an administrator-only breakdown without filling any grade field", async () => {
    load.mockResolvedValue({ ...ready, criteria: [{ position: 1, awarded_points: 1, max_points: 2 }] });
    render(<AiFeedbackPanel {...props} audience="administrator" rubric={[{ position: 1, name: "Accuracy", points: 2 }]} />);
    expect(await screen.findByText("Accuracy")).toBeTruthy();
    expect(screen.getByText("Review assistance")).toBeTruthy();
    expect(screen.getByText("Not an official grade")).toBeTruthy();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});


describe("AiFeedbackPanel request lifecycle (JHEP-248)", () => {
  it("times out a stalled request and ignores its late result after retry", async () => {
    vi.useFakeTimers();

    let resolveOlder!: (value: AiFeedback) => void;

    load.mockImplementationOnce(
      () => new Promise<AiFeedback>((resolve) => {
        resolveOlder = resolve;
      }),
    );

    load.mockResolvedValueOnce({
      state: "ready",
      improvements: "Recovered feedback",
    });

    render(<AiFeedbackPanel {...props} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(load).toHaveBeenCalledTimes(1);

    const originalSignal = load.mock.calls[0][4];

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });

    expect(originalSignal.aborted).toBe(true);

    expect(
      screen.getByRole("heading", {
        name: "Feedback unavailable",
      }),
    ).toBeTruthy();

    await act(async () => {
      screen.getByRole("button", {
        name: "Check feedback again",
      }).click();

      await vi.advanceTimersByTimeAsync(0);
    });

    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Recovered feedback")).toBeTruthy();

    await act(async () => {
      resolveOlder({
        state: "ready",
        improvements: "Obsolete feedback",
      });
    });

    expect(screen.queryByText("Obsolete feedback")).toBeNull();
    expect(screen.getByText("Recovered feedback")).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("cancels scheduled polling when the panel unmounts", async () => {
    vi.useFakeTimers();

    load.mockResolvedValue({ state: "processing" });

    const view = render(<AiFeedbackPanel {...props} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(load).toHaveBeenCalledTimes(1);

    expect(
      screen.getByRole("heading", {
        name: "Generating feedback",
      }),
    ).toBeTruthy();

    view.unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("aborts an in-flight request when the panel unmounts", async () => {
    vi.useFakeTimers();

    let resolvePending!: (value: AiFeedback) => void;

    load.mockImplementationOnce(
      () => new Promise<AiFeedback>((resolve) => {
        resolvePending = resolve;
      }),
    );

    const view = render(<AiFeedbackPanel {...props} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(load).toHaveBeenCalledTimes(1);

    const signal = load.mock.calls[0][4];

    view.unmount();

    expect(signal.aborted).toBe(true);

    await act(async () => {
      resolvePending({ state: "processing" });
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(load).toHaveBeenCalledTimes(1);
  });
});
