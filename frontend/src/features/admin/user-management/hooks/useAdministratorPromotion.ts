"use client";

import { useEffect, useRef, useState } from "react";

import { ApiError } from "@/shared/api/api-client";
import {
  getAdministratorPromotionEligibility,
  promoteAdministrator,
  type AdministratorPromotionEligibility,
  type AdministratorPromotionResult,
} from "@/features/admin/user-management/api/admin-promotion-api";
import type { AdminUserItem } from "@/features/admin/user-management/api/admin-users-api";

type Preview = {
  revision: number;
  data: AdministratorPromotionEligibility | null;
  error: string | null;
};

function apiCode(error: ApiError): string | null {
  const detail = error.detail;
  return detail &&
    typeof detail === "object" &&
    "code" in detail &&
    typeof detail.code === "string"
    ? detail.code
    : null;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const detail = error.detail;
    if (
      detail &&
      typeof detail === "object" &&
      "message" in detail &&
      typeof detail.message === "string"
    )
      return detail.message;
    return error.message;
  }
  return "Unable to reach the server. Check your connection and try again.";
}

interface UseAdministratorPromotionOptions {
  token: string;
  user: AdminUserItem;
  onCancel: (refreshList: boolean) => void;
  onSuccess: (result: AdministratorPromotionResult) => void;
  onUnauthorized: (error: ApiError) => void;
}

export function useAdministratorPromotion({
  token,
  user,
  onCancel,
  onSuccess,
  onUnauthorized,
}: UseAdministratorPromotionOptions) {
  const [revision, setRevision] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [reauthenticate, setReauthenticate] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const inFlight = useRef(false);
  const mounted = useRef(false);
  const problemRef = useRef<HTMLDivElement>(null);
  const onUnauthorizedRef = useRef(onUnauthorized);

  useEffect(() => {
    onUnauthorizedRef.current = onUnauthorized;
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getAdministratorPromotionEligibility(token, user.id)
      .then((data) => {
        if (cancelled) return;
        setPreview({ revision, data, error: null });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401)
          onUnauthorizedRef.current(error);
        setPreview({ revision, data: null, error: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [token, user.id, revision]);

  useEffect(() => {
    if (problem) problemRef.current?.focus();
  }, [problem]);

  const current = preview?.revision === revision ? preview : null;
  const eligibility = current?.data ?? null;
  const target = eligibility?.target ?? user;
  const fresh = Boolean(eligibility?.recent_authentication) && !reauthenticate;
  const ready =
    Boolean(eligibility?.eligible) && fresh && !needsRefresh && !busy;
  const valid =
    email.trim().toLowerCase() === target.email.toLowerCase() &&
    reason.trim().length > 0 &&
    reason.trim().length <= 1000 &&
    confirmed;

  function refresh() {
    if (inFlight.current) return;
    setProblem(null);
    setNeedsRefresh(false);
    setReauthenticate(false);
    setEmail("");
    setReason("");
    setConfirmed(false);
    setRevision((value) => value + 1);
  }

  async function submit() {
    if (!ready || !valid || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    setAttempted(true);
    try {
      const result = await promoteAdministrator(token, target.id, {
        confirmation_email: email.trim(),
        reason: reason.trim(),
        confirm: true,
      });
      if (mounted.current) onSuccess(result);
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorizedRef.current(error);
        setNeedsRefresh(true);
        setProblem("Your session changed. Sign in again before continuing.");
      } else if (
        error instanceof ApiError &&
        apiCode(error) === "ADMIN_PROMOTION_REAUTH_REQUIRED"
      ) {
        setReauthenticate(true);
        setProblem(errorMessage(error));
      } else if (
        error instanceof ApiError &&
        apiCode(error) === "ADMIN_PROMOTION_EMAIL_MISMATCH"
      ) {
        setEmail("");
        setConfirmed(false);
        setNeedsRefresh(true);
        setProblem(
          `${errorMessage(error)} Refresh eligibility before trying again.`,
        );
      } else {
        setNeedsRefresh(true);
        setProblem(
          error instanceof ApiError && error.status < 500
            ? `${errorMessage(error)} Refresh eligibility before trying again.`
            : "We could not confirm whether access changed. Refresh eligibility to check the current account before trying again.",
        );
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function cancel() {
    if (!inFlight.current) onCancel(attempted);
  }

  return {
    current,
    eligibility,
    target,
    fresh,
    ready,
    valid,
    busy,
    problem,
    needsRefresh,
    problemRef,
    email,
    setEmail,
    reason,
    setReason,
    confirmed,
    setConfirmed,
    refresh,
    submit,
    cancel,
  };
}
