"use client";

import { useCallback, useEffect, useState } from "react";

import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import {
  getGradingPermissions,
  getPendingManualResponses,
} from "@/lib/manual-grading-api";
import type {
  GradingPermissions,
  ManualGradeQueueResponse,
  ManualResponseType,
} from "@/types/exam-api.types";

export type QueueFilter = "all" | ManualResponseType;
export type QueueLoadStatus = "loading" | "ready" | "error";

export function useManualGradingQueue() {
  const { token, role, ready, handleError } = useDemoSession();
  const [status, setStatus] = useState<QueueLoadStatus>("loading");
  const [permissions, setPermissions] = useState<GradingPermissions>({
    short_answer: false,
    essay: false,
  });
  const [queue, setQueue] = useState<ManualGradeQueueResponse>({
    items: [],
    count: 0,
  });
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [error, setError] = useState<string | null>(null);

  const canReview = role === "administrator" || role === "contributor";

  const load = useCallback(
    async (activeToken: string, activeFilter: QueueFilter) => {
      setStatus("loading");
      setError(null);
      try {
        const [ownPermissions, pending] = await Promise.all([
          getGradingPermissions(activeToken),
          getPendingManualResponses(
            activeToken,
            activeFilter === "all" ? undefined : activeFilter,
          ),
        ]);
        setPermissions(ownPermissions);
        setQueue(pending);
        setStatus("ready");
      } catch (loadError: unknown) {
        if (loadError instanceof ApiError && loadError.status === 401) {
          handleError(loadError);
          return;
        }
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load the grading queue.",
        );
        setStatus("error");
      }
    },
    [handleError],
  );

  useEffect(() => {
    if (!ready || !token || !canReview) return;
    void Promise.resolve().then(() => load(token, filter));
  }, [ready, token, canReview, filter, load]);

  function retry() {
    if (token) void load(token, filter);
  }

  return {
    ready,
    canReview,
    status,
    permissions,
    queue,
    filter,
    setFilter,
    error,
    retry,
  };
}
