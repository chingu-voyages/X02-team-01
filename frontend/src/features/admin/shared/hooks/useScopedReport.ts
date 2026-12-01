"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError } from "@/shared/api/api-client";

type ReportScope<F> = { token: string; filters: F; retry: number };
type ReportResult<T> =
  | { status: "ready"; data: T }
  | { status: "error"; message: string }
  | { status: "forbidden" };

type ReportSnapshot<F, T> = {
  scope: ReportScope<F>;
  result: ReportResult<T>;
};

type SuccessfulReport<F, T> = { scope: ReportScope<F>; data: T };

/** Filters must be memoized by the caller. Only the current request may settle. */
export function useScopedReport<F, T>({
  token,
  filters,
  enabled,
  fetchReport,
  onUnauthorized,
  fallbackError,
}: {
  token: string;
  filters: F;
  enabled: boolean;
  fetchReport: (token: string, filters: F) => Promise<T>;
  onUnauthorized: (error: ApiError) => void;
  fallbackError: string;
}) {
  const [retry, setRetry] = useState(0);
  const [snapshot, setSnapshot] = useState<ReportSnapshot<F, T> | null>(null);
  const [lastSuccess, setLastSuccess] = useState<SuccessfulReport<F, T> | null>(null);
  const scope = useMemo(() => ({ token, filters, retry }), [token, filters, retry]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    void (async () => {
      try {
        const data = await fetchReport(scope.token, scope.filters);
        if (cancelled) return;
        setSnapshot({ scope, result: { status: "ready", data } });
        setLastSuccess({ scope, data });
      } catch (error: unknown) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          onUnauthorized(error);
          return;
        }
        const result: ReportResult<T> = error instanceof ApiError && error.status === 403
          ? { status: "forbidden" }
          : { status: "error", message: error instanceof Error ? error.message : fallbackError };
        setSnapshot({ scope, result });
      }
    })();

    return () => { cancelled = true; };
  }, [enabled, scope, fetchReport, onUnauthorized, fallbackError]);

  const current = snapshot?.scope === scope ? snapshot.result : null;
  const previous = lastSuccess?.scope.token === token ? lastSuccess : null;
  return {
    status: !enabled ? "waiting" as const : current?.status ?? "loading" as const,
    data: enabled && current?.status === "ready" ? current.data : null,
    error: enabled && current?.status === "error" ? current.message : null,
    previous,
    retry: () => setRetry((value) => value + 1),
  };
}
