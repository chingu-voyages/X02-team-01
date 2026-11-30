"use client";

import { useCallback, useEffect, useState } from "react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import {
  getWrittenResponseDetail,
  submitManualGrade,
} from "@/lib/manual-grading-api";
import type { WrittenResponseDetail } from "@/types/exam-api.types";

export type ReviewLoadState =
  | { status: "loading" }
  | { status: "ready"; data: WrittenResponseDetail }
  | { status: "error"; message: string };

export function useManualReview(attemptId: string, questionVersionId: string) {
  const { token, role, ready, handleError } = useDemoSession();
  const [state, setState] = useState<ReviewLoadState>({ status: "loading" });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canReview = role === "administrator" || role === "contributor";

  const load = useCallback(
    async (activeToken: string) => {
      setState({ status: "loading" });
      try {
        const data = await getWrittenResponseDetail(
          activeToken,
          attemptId,
          questionVersionId,
        );
        setState({ status: "ready", data });
      } catch (error: unknown) {
        if (error instanceof ApiError && error.status === 401) {
          handleError(error);
          return;
        }
        setState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Unable to load this response.",
        });
      }
    },
    [attemptId, questionVersionId, handleError],
  );

  useEffect(() => {
    if (!ready || !token || !canReview) return;
    void Promise.resolve().then(() => load(token));
  }, [ready, token, canReview, load]);

  function retry() {
    if (token) void load(token);
  }

  async function recordGrade(rawScore: string, rawFeedback: string) {
    if (!token || state.status !== "ready") return;

    const maxPoints = state.data.max_points;
    const parsed = Number(rawScore);
    if (
      rawScore.trim() === "" ||
      !Number.isInteger(parsed) ||
      parsed < 0 ||
      parsed > maxPoints
    ) {
      setSubmitError(`Enter a whole number from 0 to ${maxPoints}.`);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setSuccess(null);
    try {
      const result = await submitManualGrade(
        token,
        attemptId,
        questionVersionId,
        parsed,
        rawFeedback.trim() ? rawFeedback.trim() : null,
      );
      setSuccess(
        result.action === "revised"
          ? `Grade revised to ${result.score}/${result.max_points}.`
          : `Final grade recorded: ${result.score}/${result.max_points}.`,
      );
      await load(token);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : "Unable to record the grade.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return {
    ready,
    canReview,
    state,
    submitting,
    submitError,
    success,
    retry,
    recordGrade,
  };
}
