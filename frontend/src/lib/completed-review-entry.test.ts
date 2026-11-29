import { describe, expect, it } from "vitest";

import { getCompletedReviewHref } from "./completed-review-entry";

const attemptId = "11111111-1111-4111-8111-111111111111";
const otherAttemptId = "22222222-2222-4222-8222-222222222222";
const href = `/exams/${attemptId}/review`;
const submitted = { attempt_id: attemptId, status: "submitted" };

describe("JHEP-73 completed review entry rules", () => {
  it("returns the configured canonical route for the same submitted attempt", () => {
    expect(getCompletedReviewHref(attemptId, submitted, href)).toBe(href);
  });

  it.each([true, false])(
    "allows submitted attempts when grading_complete=%s",
    (gradingComplete) => {
      const result = { ...submitted, grading_complete: gradingComplete };
      expect(getCompletedReviewHref(attemptId, result, href)).toBe(href);
    },
  );

  it.each(["in_progress", "draft", "abandoned", "completed", "", "submitted "])(
    "does not treat status %j as a submitted attempt",
    (status) => {
      expect(
        getCompletedReviewHref(attemptId, { ...submitted, status }, href),
      ).toBeUndefined();
    },
  );

  it.each([otherAttemptId, "", "invalid-attempt"])(
    "rejects a response for attempt %j",
    (responseAttemptId) => {
      expect(
        getCompletedReviewHref(
          attemptId,
          { ...submitted, attempt_id: responseAttemptId },
          href,
        ),
      ).toBeUndefined();
    },
  );

  it.each([
    "",
    "not-a-uuid",
    ` ${attemptId}`,
    `${attemptId} `,
    `${attemptId}\n`,
    `${attemptId}\r\n`,
    `${attemptId}/../${otherAttemptId}`,
    `${attemptId}?attempt=${otherAttemptId}`,
    `${attemptId}#review`,
    attemptId.replaceAll("-", ""),
  ])("rejects malformed route attempt %j", (invalidAttemptId) => {
    expect(
      getCompletedReviewHref(
        invalidAttemptId,
        { ...submitted, attempt_id: invalidAttemptId },
        `/exams/${encodeURIComponent(invalidAttemptId)}/review`,
      ),
    ).toBeUndefined();
  });

  it.each([
    undefined,
    "",
    " ",
    `/exams/${otherAttemptId}/review`,
    `/exams/${attemptId}/results`,
    `/exams/${attemptId}/review/questions/unknown`,
    "https://example.com/review",
    "//example.com/review",
    "javascript:alert(1)",
    `${href}?attemptId=${otherAttemptId}`,
    `${href}/../results`,
    `${href}#other`,
    ` ${href}`,
    `${href}\n`,
  ])("does not offer missing or noncanonical destination %j", (destination) => {
    expect(
      getCompletedReviewHref(attemptId, submitted, destination),
    ).toBeUndefined();
  });

  it("accepts a consistently cased UUID containing letters", () => {
    const id = "ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF";
    const destination = `/exams/${id}/review`;
    expect(
      getCompletedReviewHref(
        id,
        { attempt_id: id, status: "submitted" },
        destination,
      ),
    ).toBe(destination);
  });

  it("does not change the saved result, answers, or score", () => {
    const questions = Object.freeze([{ learner_response: "Saved answer" }]);
    const result = Object.freeze({
      ...submitted,
      score_percent: 50,
      grading_complete: false,
      questions,
    });
    const before = JSON.stringify(result);

    for (let index = 0; index < 3; index += 1) {
      expect(getCompletedReviewHref(attemptId, result, href)).toBe(href);
    }

    expect(JSON.stringify(result)).toBe(before);
    expect(result.questions).toBe(questions);
  });
});
