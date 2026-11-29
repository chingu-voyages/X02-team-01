/** UI eligibility only: the review API must independently enforce ownership. */
type ReviewableResult = Readonly<{
  attempt_id: string;
  status: string;
}>;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Keep the results entry tied to its own submitted attempt and known route.
 * A missing destination stays missing; do not invent a link when review is
 * unavailable. Submission, not completion of manual grading, enables review.
 * This validates the configured route, not the review service's availability.
 */
export function getCompletedReviewHref(
  attemptId: string,
  result: ReviewableResult,
  reviewHref?: string,
): string | undefined {
  if (
    attemptId.length !== 36 ||
    !uuidPattern.test(attemptId) ||
    result.attempt_id !== attemptId ||
    result.status !== "submitted"
  ) {
    return undefined;
  }

  const expectedHref = `/exams/${encodeURIComponent(attemptId)}/review`;
  return reviewHref === expectedHref ? expectedHref : undefined;
}
