import { beforeEach, describe, expect, it, vi } from "vitest";
import { getQuestionTypeAvailability } from "./exam-question-mix-api";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/shared/api/api-client", () => ({ apiRequest: mocks.apiRequest }));
const valid = {
  certification_id: "cert", category_id: "cat", multiple_choice: 5, short_answer: 3, essay: 0,
  certification_published: true, category_published: true,
};
beforeEach(() => vi.clearAllMocks());

describe("question type availability contract", () => {
  it("uses the administrator endpoint and preserves explicit zero", async () => {
    mocks.apiRequest.mockResolvedValue(valid);
    await expect(getQuestionTypeAvailability("token", "cert", "cat")).resolves.toEqual(valid);
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/admin/practice-exams/question-availability?certification_id=cert&category_id=cat", "token", { method: "GET" },
    );
  });
  it.each([
    null, {}, { ...valid, category_id: "other" }, { ...valid, essay: -1 },
    { ...valid, short_answer: 1.5 }, { ...valid, multiple_choice: "5" },
  ])("rejects malformed or mismatched availability", async (response) => {
    mocks.apiRequest.mockResolvedValue(response);
    await expect(getQuestionTypeAvailability("token", "cert", "cat")).rejects.toThrow(/verified/);
  });
});
