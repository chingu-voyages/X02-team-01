"use client";

import { useId } from "react";

import type { ApiError } from "@/shared/api/api-client";
import type { AdministratorPromotionResult } from "@/features/admin/user-management/api/admin-promotion-api";
import type { AdminUserItem } from "@/features/admin/user-management/api/admin-users-api";

import AccessDialog, {
  AccessError,
  accessActions,
  accessPrimary,
  accessSecondary,
} from "./AccessDialog";
import { useAdministratorPromotion } from "@/features/admin/user-management/hooks/useAdministratorPromotion";

type Props = {
  token: string;
  user: AdminUserItem;
  onCancel: (refreshList: boolean) => void;
  onSuccess: (result: AdministratorPromotionResult) => void;
  onUnauthorized: (error: ApiError) => void;
  onSignInAgain: () => void;
};

export default function AdministratorPromotionDialog({
  token,
  user,
  onCancel,
  onSuccess,
  onUnauthorized,
  onSignInAgain,
}: Props) {
  const formId = useId();
  const {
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
  } = useAdministratorPromotion({
    token,
    user,
    onCancel,
    onSuccess,
    onUnauthorized,
  });

  return (
    <AccessDialog
      title="Grant Administrator access"
      busy={busy}
      onCancel={cancel}
    >
      <div className="min-w-0 rounded-xl border border-brand-border bg-brand-surface/70 p-3.5 wrap-anywhere">
        <p className="font-semibold text-brand-text">
          {target.fullName || "Unnamed account"}
        </p>
        <p className="text-sm text-brand-text/80">{target.email}</p>
        <p className="mt-1 text-xs font-medium text-brand-text/75">
          Current role: {target.role}
        </p>
      </div>

      {!current && (
        <p role="status" className="text-sm text-brand-text/75">
          Checking account eligibility…
        </p>
      )}

      {current?.error && <AccessError message={current.error} />}

      {eligibility && (
        <div className="space-y-2 text-sm">
          <h3 className="font-semibold text-brand-text">Account eligibility</h3>
          <p>Email: {target.is_verified ? "Verified" : "Not verified"}</p>
          <p>
            Two-factor enrollment:{" "}
            {eligibility.mfa_enrolled ? "Confirmed" : "Not enabled"}
          </p>
          {eligibility.eligible ? (
            <p className="font-medium text-emerald-800">
              All account eligibility checks passed.
            </p>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-950">
              <p className="font-semibold">Account not eligible</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {eligibility.issues.map((issue) => (
                  <li key={issue.code}>{issue.message}</li>
                ))}
              </ul>
            </div>
          )}
          {eligibility.eligible && !fresh && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-950">
              <p className="font-semibold">Fresh sign-in required</p>
              <p className="mt-1 leading-relaxed">
                Sign in again using your password and two-factor verification.
                Then return to Users &amp; Access and select this account again.
                Authentication must be recent (within{" "}
                {Math.ceil(eligibility.authentication_max_age_seconds / 60)}{" "}
                minutes).
              </p>
            </div>
          )}
        </div>
      )}

      {problem && (
        <div ref={problemRef} tabIndex={-1} className="outline-none">
          <AccessError message={problem} />
        </div>
      )}

      {eligibility?.eligible && fresh && (
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="min-w-0 space-y-4"
        >
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm leading-relaxed text-amber-950">
            This grants full administrative access, including user management,
            question publication and exam configuration. The recipient’s
            existing privileged sessions will be invalidated, and the change
            will be recorded in the audit trail.
          </p>
          <fieldset
            disabled={!ready}
            className="min-w-0 space-y-3 disabled:opacity-70"
          >
            <legend className="sr-only">Confirm administrator promotion</legend>
            <label className="block space-y-1.5 text-sm font-semibold text-brand-text">
              <span>Reason for granting access</span>
              <textarea
                rows={3}
                maxLength={1000}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="block w-full min-w-0 resize-y rounded-xl border border-brand-border p-3 font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              />
            </label>
            <p className="text-right text-xs text-brand-text/65">
              {reason.length}/1000
            </p>
            <label className="block space-y-1.5 text-sm font-semibold text-brand-text">
              <span>Confirm the account email</span>
              <input
                type="text"
                inputMode="email"
                autoComplete="off"
                spellCheck={false}
                maxLength={255}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="block min-h-10 w-full min-w-0 rounded-xl border border-brand-border px-3.5 py-2 font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              />
            </label>
            {email.trim() &&
              email.trim().toLowerCase() !== target.email.toLowerCase() && (
                <p className="text-xs text-red-800">
                  Enter the selected account’s email address.
                </p>
              )}
            <label className="flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border border-brand-border p-3.5 text-sm">
              <input
                type="checkbox"
                required
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="mt-0.5 size-5 shrink-0 cursor-pointer accent-brand-primary"
              />
              <span>
                I understand that this grants full administrator privileges.
              </span>
            </label>
          </fieldset>
        </form>
      )}

      <div className={accessActions}>
        <button
          type="button"
          data-dialog-cancel
          disabled={busy}
          onClick={cancel}
          className={accessSecondary}
        >
          Cancel
        </button>
        {eligibility?.eligible && !fresh && (
          <button
            type="button"
            className={accessPrimary}
            onClick={onSignInAgain}
          >
            Sign in again
          </button>
        )}
        {current &&
          (needsRefresh || !eligibility?.eligible || current.error) && (
            <button
              type="button"
              disabled={busy}
              className={accessSecondary}
              onClick={refresh}
            >
              Refresh eligibility
            </button>
          )}
        {eligibility?.eligible && fresh && (
          <button
            type="submit"
            form={formId}
            disabled={!ready || !valid}
            className={accessPrimary}
          >
            {busy ? "Granting access…" : "Confirm Administrator promotion"}
          </button>
        )}
      </div>
    </AccessDialog>
  );
}
