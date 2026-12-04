"use client";

import { useEffect, useRef, useState } from "react";

import { ApiError } from "@/lib/api-client";
import { auditPageSize, getAdminAuditLog } from "@/lib/admin-audit-log-api";
import {
  normalizeAuditFilters,
  validateAuditFilters,
} from "@/features/admin/admin-audit/audit-log-validation";
import {
  emptyAuditFilters,
  type AppliedAuditFilters,
  type AuditLogFiltersValue,
  type AuditLogPage,
} from "@/types/admin-audit-log.types";

type AuditRequest = { filters: AppliedAuditFilters; offset: number };
type LoadState = {
  request: AuditRequest;
  token: string;
  page: AuditLogPage | null;
  error: string | null;
  forbidden: boolean;
};

/** Owns server filtering, paging, reloads, and out-of-order response protection. */
export function useAdminAuditLog(
  token: string,
  onUnauthorized: (error: unknown) => void,
) {
  const [draft, setDraft] = useState<AuditLogFiltersValue>({
    ...emptyAuditFilters,
  });
  const [validationError, setValidationError] = useState<string | null>(null);
  const [request, setRequest] = useState<AuditRequest>({
    filters: { ...emptyAuditFilters },
    offset: 0,
  });
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const requestRef = useRef(request);

  function beginRequest(next: AuditRequest): void {
    requestRef.current = next;
    setRequest(next);
  }

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const isCurrent = () => !cancelled && requestRef.current === request;
    getAdminAuditLog(token, request.filters, request.offset, controller.signal)
      .then((page) => {
        if (!isCurrent()) return;
        // Data may have been removed since the last page was fetched.
        // Fetch the last existing page instead of stranding users on an empty one.
        // Recover only if the requested offset is now outside the result set.
        // An empty page that is still in range must not trigger a fetch loop.
        if (
          request.offset > 0 &&
          page.items.length === 0 &&
          page.total > 0 &&
          page.total <= request.offset
        ) {
          const lastOffset =
            Math.floor((page.total - 1) / auditPageSize) * auditPageSize;
          const next = { ...request, offset: lastOffset };
          requestRef.current = next;
          setRequest(next);
          return;
        }
        setLoaded({ request, token, page, error: null, forbidden: false });
      })
      .catch((error: unknown) => {
        if (!isCurrent()) return;
        if (error instanceof ApiError && error.status === 401)
          onUnauthorized(error);
        setLoaded({
          request,
          token,
          page: null,
          forbidden: error instanceof ApiError && error.status === 403,
          error:
            error instanceof Error
              ? error.message
              : "Unable to load audit events.",
        });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [request, token, onUnauthorized]);

  const current =
    loaded?.request === request && loaded.token === token ? loaded : null;
  const page = current?.page ?? null;

  function updateDraft<K extends keyof AuditLogFiltersValue>(
    key: K,
    value: AuditLogFiltersValue[K],
  ) {
    setDraft((previous) => ({
      ...previous,
      ...(key === "actor_search" ? { actor_id: "" } : {}),
      [key]: value,
    }));
    setValidationError(null);
  }

  function applyFilters(): void {
    const error = validateAuditFilters(draft);
    if (error) {
      setValidationError(error);
      return;
    }
    setValidationError(null);
    const filters = normalizeAuditFilters(draft);
    setDraft(filters);
    beginRequest({ filters, offset: 0 });
  }

  function clearFilters(): void {
    setDraft({ ...emptyAuditFilters });
    setValidationError(null);
    beginRequest({ filters: { ...emptyAuditFilters }, offset: 0 });
  }

  /** Use the last applied filters, not unsaved draft edits, when selecting an actor. */
  function filterByActor(actorId: string): void {
    const filters = {
      ...requestRef.current.filters,
      actor_id: actorId,
      actor_search: "",
    };
    setDraft(filters);
    setValidationError(null);
    beginRequest({ filters, offset: 0 });
  }

  function setPageOffset(offset: number): void {
    if (offset < 0 || offset === requestRef.current.offset) return;
    beginRequest({ ...requestRef.current, offset });
  }

  function refresh(): void {
    beginRequest({ ...requestRef.current });
  }

  return {
    draft,
    applied: request.filters,
    validationError,
    updateDraft,
    applyFilters,
    clearFilters,
    filterByActor,
    refresh,
    setPageOffset,
    page,
    offset: request.offset,
    loading: current === null,
    error: current?.error ?? null,
    forbidden: current?.forbidden ?? false,
  };
}
