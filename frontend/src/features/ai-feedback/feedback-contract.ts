/** The only fields the UI accepts from the read-only AI feedback endpoints. */
export type FeedbackAudience = "learner" | "reviewer" | "administrator";
export type WaitingState =
  | "deferred"
  | "not_submitted"
  | "pending"
  | "processing"
  | "unavailable";

export type CriterionFeedback = {
  position: number;
  awarded_points: number;
  max_points: number;
};

export type AiFeedback =
  | { state: WaitingState }
  | {
      state: "ready";
      provisional_score?: number;
      max_points?: number;
      strengths?: string;
      improvements: string;
      criteria?: CriterionFeedback[];
    };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function feedbackText(value: unknown): value is string {
  return typeof value === "string" && value.length <= 600;
}

/** Fail closed on malformed data. Never display feedback in a non-ready state. */
export function parseAiFeedback(value: unknown, audience: FeedbackAudience): AiFeedback {
  if (!record(value)) throw new Error("Invalid AI feedback");
  const { state, provisional_score: provisionalScore, max_points: maxPoints, strengths, improvements, criteria } = value;
  if (state === "deferred" || state === "not_submitted" || state === "pending" ||
      state === "processing" || state === "unavailable") {
    return { state };
  }
  if (state !== "ready" || !feedbackText(improvements)) {
    throw new Error("Invalid AI feedback");
  }
  // Non-admin views accept only the improvement field, even if a stale or
  // malformed server response also contains private scoring information.
  if (audience !== "administrator") return { state, improvements };
  if (!integer(provisionalScore) || !integer(maxPoints) ||
      maxPoints <= 0 || provisionalScore < 0 || provisionalScore > maxPoints ||
      !feedbackText(strengths) ||
      !(strengths.trim() || improvements.trim())) {
    throw new Error("Invalid AI feedback");
  }
  const result: AiFeedback = { state, provisional_score: provisionalScore, max_points: maxPoints, strengths, improvements };
  if (!Array.isArray(criteria) || criteria.length === 0 || criteria.length > 12) {
    throw new Error("Invalid AI rubric feedback");
  }
  const breakdown = criteria.map((item: unknown): CriterionFeedback => {
    if (!record(item)) throw new Error("Invalid AI criterion");
    const { position, awarded_points: awardedPoints, max_points: criterionMaxPoints } = item;
    if (!integer(position) || position <= 0 || !integer(awardedPoints) ||
        !integer(criterionMaxPoints) || criterionMaxPoints <= 0 || awardedPoints < 0 || awardedPoints > criterionMaxPoints) {
      throw new Error("Invalid AI criterion");
    }
    return { position, awarded_points: awardedPoints, max_points: criterionMaxPoints };
  });
  if (new Set(breakdown.map((item) => item.position)).size !== breakdown.length ||
      breakdown.reduce((sum, item) => sum + item.awarded_points, 0) !== provisionalScore ||
      breakdown.reduce((sum, item) => sum + item.max_points, 0) !== maxPoints) {
    throw new Error("Invalid AI rubric feedback");
  }
  return { ...result, criteria: breakdown.sort((a, b) => a.position - b.position) };
}
