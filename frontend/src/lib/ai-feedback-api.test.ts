import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/lib/api-client";
import { getAiFeedback } from "./ai-feedback-api";

vi.mock("@/lib/api-client", () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);
const signal = new AbortController().signal;
beforeEach(() => request.mockReset());

describe("read-only AI feedback API", () => {
  it.each([
    ["learner", "/exams/a%2Fb/responses/c%20d/ai-feedback"],
    ["reviewer", "/admin/grading/responses/a%2Fb/c%20d/ai-feedback"],
    ["administrator", "/admin/grading/responses/a%2Fb/c%20d/ai-feedback"],
  ] as const)("uses the authenticated %s GET route", async (audience, path) => {
    request.mockResolvedValue({ state: "deferred" });
    expect(await getAiFeedback(audience, "a/b", "c d", "session", signal)).toEqual({ state: "deferred" });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(path, "session", { method: "GET", signal });
  });
  it("rejects malformed ready responses", async () => {
    request.mockResolvedValue({ state: "ready", provisional_score: 10, max_points: 1 });
    await expect(getAiFeedback("learner", "a", "q", "session", signal)).rejects.toThrow("Invalid AI feedback");
  });
});
