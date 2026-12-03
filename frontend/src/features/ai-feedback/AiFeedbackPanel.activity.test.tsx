import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAiFeedback } from "@/lib/ai-feedback-api";
import { ApiError } from "@/lib/api-client";
import AiFeedbackPanel from "./AiFeedbackPanel";
import type { AiFeedback } from "./feedback-contract";

vi.mock("@/lib/ai-feedback-api", () => ({ getAiFeedback: vi.fn() }));
const load = vi.mocked(getAiFeedback);
const props = { audience: "administrator" as const, attemptId: "attempt", questionId: "question", token: "session" };
const previous: AiFeedback = {
  state: "ready", provisional_score: 1, max_points: 2,
  strengths: "Previous review strengths", improvements: "Previous review guidance",
};
function route(mode: "visible" | "hidden") {
  return <Activity mode={mode}><AiFeedbackPanel {...props} /></Activity>;
}

beforeEach(() => { load.mockReset(); });
afterEach(cleanup);

describe("JHEP-235 cached AI feedback lifecycle", () => {
  it("hides retained reviewer feedback until the restored route is reauthorized", async () => {
    let rejectReload!: (reason: unknown) => void;
    load.mockResolvedValueOnce(previous)
      .mockImplementationOnce(() => new Promise<AiFeedback>((_resolve, reject) => {
        rejectReload = reject;
      }));
    const { rerender, container } = render(route("visible"));
    await screen.findByText("Previous review guidance");
    await act(async () => { rerender(route("hidden")); });
    await act(async () => { rerender(route("visible")); });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));

    const exposedGuidance = screen.queryByText("Previous review guidance") !== null;
    const exposedScore = screen.queryByText(/Suggested score:/) !== null;
    const checking = screen.queryByRole("heading", { name: "Checking feedback" }) !== null;
    await act(async () => { rejectReload(new ApiError(403, "Access revoked")); });
    await waitFor(() => expect(container.textContent).toBe(""));
    expect(exposedGuidance).toBe(false);
    expect(exposedScore).toBe(false);
    expect(checking).toBe(true);
  });

  it("aborts the hidden route request and ignores its late response after reveal", async () => {
    let resolveOld!: (value: AiFeedback) => void;
    load.mockImplementationOnce(() => new Promise<AiFeedback>((resolve) => {
      resolveOld = resolve;
    })).mockResolvedValueOnce({ state: "deferred" });
    const { rerender } = render(route("visible"));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await act(async () => { rerender(route("hidden")); });
    expect(load.mock.calls[0][4].aborted).toBe(true);
    await act(async () => { rerender(route("visible")); });
    await screen.findByRole("heading", { name: "Feedback deferred" });
    await act(async () => { resolveOld(previous); });
    expect(screen.queryByText("Previous review guidance")).toBeNull();
    expect(screen.queryByText(/Suggested score:/)).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
