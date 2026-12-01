"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/shared/api/api-client";
import {
  getWrittenResponseDetail,
  submitManualGrade,
} from "@/features/admin/manual-grading/api/manual-grading-api";
import type { WrittenResponseDetail } from "@/types/exam-api.types";

export type ReviewLoadState =
  | { status: "loading" }
  | { status: "ready"; data: WrittenResponseDetail }
  | { status: "error"; message: string };

type ReviewScope = {
  token: string | null;
  attemptId: string;
  questionVersionId: string;
  enabled: boolean;
  role: ReturnType<typeof useDemoSession>["role"];
};

type GradeFeedback = {
  submitting: boolean;
  submitError: string | null;
  success: string | null;
};

const loading: ReviewLoadState = { status: "loading" };
const emptyFeedback: GradeFeedback = {
  submitting: false,
  submitError: null,
  success: null,
};

export function useManualReview(attemptId: string, questionVersionId: string) {
  const { token, role, ready, handleError } = useDemoSession();
  const canReview = role === "administrator" || role === "contributor";
  const enabled = ready && canReview && Boolean(token);
  const scope = useMemo<ReviewScope>(
    () => ({ token, attemptId, questionVersionId, enabled, role }),
    [token, attemptId, questionVersionId, enabled, role],
  );
  const [stored, setStored] = useState<{
    scope: ReviewScope;
    result: ReviewLoadState;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    scope: ReviewScope;
    value: GradeFeedback;
  } | null>(null);
  const activeScope = useRef<ReviewScope | null>(null);
  const loadRevision = useRef(0);
  const mutation = useRef<ReviewScope | null>(null);

  // Never expose a previous response or its feedback during navigation.
  const state = enabled && stored?.scope === scope ? stored.result : loading;
  const gradeFeedback =
    enabled && feedback?.scope === scope ? feedback.value : emptyFeedback;

  useLayoutEffect(() => {
    activeScope.current = scope;
    return () => {
      activeScope.current = null;
      loadRevision.current += 1;
      mutation.current = null;
    };
  }, [scope]);

  const load = useCallback(async () => {
    if (!scope.enabled || !scope.token || activeScope.current !== scope) return;
    const revision = ++loadRevision.current;
    const isCurrent = () =>
      activeScope.current === scope && loadRevision.current === revision;
    setStored({ scope, result: loading });

    try {
      const data = await getWrittenResponseDetail(
        scope.token,
        scope.attemptId,
        scope.questionVersionId,
      );
      if (!isCurrent()) return;
      if (
        data.attempt_id !== scope.attemptId ||
        data.question_version_id !== scope.questionVersionId
      ) {
        throw new Error("The server returned a different written response.");
      }
      setStored({ scope, result: { status: "ready", data } });
    } catch (error: unknown) {
      if (!isCurrent()) return;
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }
      setStored({
        scope,
        result: {
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Unable to load this response.",
        },
      });
    }
  }, [scope, handleError]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
      loadRevision.current += 1;
    };
  }, [enabled, load]);

  function retry() {
    if (mutation.current !== scope) void load();
  }

  async function recordGrade(rawScore: string, rawFeedback: string) {
    if (
      !scope.enabled ||
      !scope.token ||
      activeScope.current !== scope ||
      state.status !== "ready" ||
      mutation.current === scope
    ) {
      return;
    }

    const maxPoints = state.data.max_points;
    const parsed = Number(rawScore);
    if (
      rawScore.trim() === "" ||
      !Number.isInteger(parsed) ||
      parsed < 0 ||
      parsed > maxPoints
    ) {
      setFeedback({
        scope,
        value: {
          ...gradeFeedback,
          submitError: `Enter a whole number from 0 to ${maxPoints}.`,
        },
      });
      return;
    }

    mutation.current = scope;
    setFeedback({ scope, value: { ...emptyFeedback, submitting: true } });
    try {
      const result = await submitManualGrade(
        scope.token,
        scope.attemptId,
        scope.questionVersionId,
        parsed,
        rawFeedback.trim() || null,
      );
      if (activeScope.current !== scope) return;
      setFeedback({
        scope,
        value: {
          ...emptyFeedback,
          submitting: true,
          success:
            result.action === "revised"
              ? `Grade revised to ${result.score}/${result.max_points}.`
              : `Final grade recorded: ${result.score}/${result.max_points}.`,
        },
      });
      await load();
    } catch (error: unknown) {
      if (activeScope.current !== scope) return;
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }
      setFeedback({
        scope,
        value: {
          ...emptyFeedback,
          submitting: true,
          submitError:
            error instanceof Error ? error.message : "Unable to record the grade.",
        },
      });
    } finally {
      if (mutation.current === scope) mutation.current = null;
      if (activeScope.current === scope) {
        setFeedback((current) =>
          current?.scope === scope
            ? { ...current, value: { ...current.value, submitting: false } }
            : current,
        );
      }
    }
  }

  return { ready, canReview, state, ...gradeFeedback, retry, recordGrade };
}
