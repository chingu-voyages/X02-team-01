import { afterEach, describe, expect, it, vi } from "vitest";
import { getExamHistory, parseExamHistory } from "./exam-history";
import { earlier, history, newest, pending, unavailable } from "./exam-history.fixture";

function mockResponse(body: unknown, status = 200) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("getExamHistory", () => {
  it("loads only the authenticated uncached history, sorts it and preserves every retake", async () => {
    const fetch = mockResponse({ attempts: [...history.attempts].reverse().map((attempt) => ({ ...attempt, expected_answer: "private answer key" })) });
    const controller = new AbortController();
    await expect(getExamHistory("test-token", controller.signal)).resolves.toEqual(history);
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/v1/exams/history", expect.objectContaining({ method: "GET", cache: "no-store", signal: controller.signal }));
    expect(new Headers(fetch.mock.calls[0][1]?.headers).get("Authorization")).toBe("Bearer test-token");
  });

  it("preserves empty lists", async () => {
    mockResponse({ attempts: [] });
    await expect(getExamHistory("test-token")).resolves.toEqual({ attempts: [] });
  });

  it.each([401, 403, 500, 503])("preserves HTTP %i for safe error handling", async (status) => {
    mockResponse({ detail: "Private server detail" }, status);
    await expect(getExamHistory("test-token")).rejects.toMatchObject({ name: "ApiError", status });
  });
});

describe("parseExamHistory", () => {
  it("keeps server order for equal millisecond timestamps and missing dates last", () => {
    const second = { ...earlier, submitted_at: "2026-11-28T14:00:00.123455Z" };
    expect(parseExamHistory({ attempts: [unavailable, newest, second] }).attempts).toEqual([newest, second, unavailable]);
  });

  it.each([
    null, [], {}, { attempts: null }, { attempts: [null] },
    { attempts: [newest, { ...newest }] },
    { attempts: [{ ...newest, attempt_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, { ...newest, attempt_id: "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA" }] },
    { attempts: [{ ...newest, attempt_id: "../another" }] },
    { attempts: [{ ...newest, practice_exam_id: "invalid" }] },
    { attempts: [{ ...newest, name: 42 }] },
    { attempts: [{ ...newest, certification_name: " " }] },
    { attempts: [{ ...newest, submitted_at: "invalid date" }] },
    { attempts: [{ ...newest, submitted_at: "2026-11-28T14:00:00" }] },
    { attempts: [{ ...newest, result_status: "in_progress" }] },
    { attempts: [{ ...newest, score_percent: -1 }] },
    { attempts: [{ ...newest, score_percent: 101 }] },
    { attempts: [{ ...newest, score_percent: NaN }] },
    { attempts: [{ ...newest, score_percent: Infinity }] },
    { attempts: [{ ...newest, score_percent: "85" }] },
    { attempts: [{ ...newest, passed: null }] },
    { attempts: [{ ...pending, score_percent: 70 }] },
    { attempts: [{ ...pending, passed: false }] },
    { attempts: [{ ...unavailable, passed: true }] },
    { attempts: [{ ...unavailable, score_percent: 0 }] },
  ])("rejects malformed or misleading history: %#", (body) => {
    expect(() => parseExamHistory(body)).toThrow("Unexpected exam history received.");
  });

  it("accepts true zero and perfect finalized scores", () => {
    const zero = { ...earlier, score_percent: 0 };
    const perfect = { ...newest, score_percent: 100 };
    expect(parseExamHistory({ attempts: [zero, perfect] }).attempts).toEqual([perfect, zero]);
  });
});
