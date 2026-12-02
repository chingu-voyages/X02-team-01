"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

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

type QueueSession = {
  token: string | null;
  role: ReturnType<typeof useDemoSession>["role"];
  enabled: boolean;
};
type QueueScope = {
  session: QueueSession;
  filter: QueueFilter;
  revision: number;
};
type QueueResult =
  | { status: "ready"; queue: ManualGradeQueueResponse }
  | { status: "error"; error: string };

const emptyPermissions: GradingPermissions = {
  short_answer: false,
  essay: false,
};
const emptyQueue: ManualGradeQueueResponse = { items: [], count: 0 };

export function useManualGradingQueue() {
  const { token, role, ready, handleError } = useDemoSession();
  const canReview = role === "administrator" || role === "contributor";
  const enabled = ready && canReview && Boolean(token);
  const [revision, setRevision] = useState(0);
  const session = useMemo<QueueSession>(
    () => ({ token, role, enabled }),
    [token, role, enabled],
  );
  const [selectedFilter, setSelectedFilter] = useState<{
    session: QueueSession;
    value: QueueFilter;
  } | null>(null);
  const filter =
    selectedFilter?.session === session ? selectedFilter.value : "all";
  const scope = useMemo<QueueScope>(
    () => ({ session, filter, revision }),
    [session, filter, revision],
  );
  const [stored, setStored] = useState<{
    scope: QueueScope;
    result: QueueResult;
  } | null>(null);
  const [permissionState, setPermissionState] = useState<{
    session: QueueSession;
    value: GradingPermissions;
  } | null>(null);
  const activeScope = useRef<QueueScope | null>(null);

  const result = enabled && stored?.scope === scope ? stored.result : null;
  const status: QueueLoadStatus = result?.status ?? "loading";
  const queue = result?.status === "ready" ? result.queue : emptyQueue;
  const error = result?.status === "error" ? result.error : null;
  // Keep filter buttons usable during a refresh, but never across sessions.
  const permissions =
    enabled && permissionState?.session === session
      ? permissionState.value
      : emptyPermissions;

  useLayoutEffect(() => {
    activeScope.current = scope;
    return () => {
      activeScope.current = null;
    };
  }, [scope]);

  useEffect(() => {
    const activeToken = scope.session.token;
    if (!scope.session.enabled || !activeToken) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && activeScope.current === scope;

    async function load(token: string) {
      try {
        const [ownPermissions, pending] = await Promise.all([
          getGradingPermissions(token),
          getPendingManualResponses(
            token,
            scope.filter === "all" ? undefined : scope.filter,
          ),
        ]);
        if (!isCurrent()) return;
        setPermissionState({ session: scope.session, value: ownPermissions });
        setStored({ scope, result: { status: "ready", queue: pending } });
      } catch (loadError: unknown) {
        if (!isCurrent()) return;
        if (loadError instanceof ApiError && loadError.status === 401) {
          handleError(loadError);
          return;
        }
        setStored({
          scope,
          result: {
            status: "error",
            error:
              loadError instanceof Error
                ? loadError.message
                : "Unable to load the grading queue.",
          },
        });
      }
    }

    void load(activeToken);
    return () => {
      cancelled = true;
    };
  }, [scope, handleError]);

  function setFilter(value: QueueFilter) {
    setSelectedFilter({ session, value });
  }

  function retry() {
    if (enabled) setRevision((value) => value + 1);
  }

  return {
    ready,
    canReview,
    canSeeAiScore: role === "administrator",
    status,
    permissions,
    queue,
    filter,
    setFilter,
    error,
    retry,
  };
}
