"use client";

import QRCode from "qrcode";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, LogOut, ShieldCheck } from "lucide-react";
import PageHeader from "@/components/layouts/PageHeader";
import { useAuth, useDemoSession } from "@/features/auth/AuthProvider";
import { isEnrollmentOnlyToken } from "@/features/auth/session-scope";
import { useAuthOperation } from "../useAuthOperation";
import { AuthRequestError, requestAuth } from "../login/auth-request";

type MfaStatus = {
  configured: boolean;
  available: boolean;
  mandatory: boolean;
  enrolled: boolean;
};
type SetupData = { otpauth_uri: string; secret: string };
type Confirmation = { recovery_codes: string[] };

class SecurityRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function securityRequest<T>(
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const { response, data } = await requestAuth(
    `/api/v1/auth/mfa/${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
    },
    () => undefined,
  );
  if (!response.ok) {
    let message = "Unable to complete the security request. Try again.";
    if (response.status === 401) {
      message =
        "Your security session has expired or changed. Sign in again to continue.";
    } else if (data && typeof data === "object") {
      if ("message" in data && typeof data.message === "string")
        message = data.message;
      else if ("detail" in data && typeof data.detail === "string")
        message = data.detail;
      else if (
        "detail" in data &&
        data.detail &&
        typeof data.detail === "object" &&
        "message" in data.detail &&
        typeof data.detail.message === "string"
      )
        message = data.detail.message;
    }
    throw new SecurityRequestError(response.status, message);
  }
  return data as T;
}

const primary =
  "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand-accent px-7 py-2.5 text-sm font-semibold text-brand-text shadow-xs transition-colors hover:bg-brand-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";
const secondary =
  "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-brand-border bg-white px-5 py-2 text-sm font-semibold text-brand-text transition-colors hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

function SecurityWorkspace({
  token,
  logout,
}: {
  token: string;
  logout: () => void;
}) {
  const restricted = isEnrollmentOnlyToken(token);
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryKey, setRetryKey] = useState(0);
  const [error, setError] = useState("");
  const [mustSignIn, setMustSignIn] = useState(false);
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const operation = useAuthOperation(token, true);
  const codeInput = useRef<HTMLInputElement>(null);
  const recoveryHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    securityRequest<MfaStatus>(token, "status", { signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) return;
        setStatus(next);
        setError("");
        setMustSignIn(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof Error
            ? caught.message
            : "Unable to load security settings.",
        );
        setMustSignIn(
          caught instanceof SecurityRequestError &&
            [401, 403].includes(caught.status),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, retryKey]);

  useEffect(() => {
    if (recoveryCodes) recoveryHeading.current?.focus();
  }, [recoveryCodes]);

  function retryStatus() {
    setLoading(true);
    setError("");
    setRetryKey((value) => value + 1);
  }

  function displayError(caught: unknown) {
    setError(
      caught instanceof Error ? caught.message : "Network error. Try again.",
    );
    setMustSignIn(
      caught instanceof SecurityRequestError &&
        [401, 403, 409].includes(caught.status),
    );
  }

  async function startSetup() {
    if (
      !status?.configured ||
      !status.available ||
      status.enrolled ||
      mustSignIn
    )
      return;
    const request = operation.begin();
    if (!request) return;
    setBusy(true);
    setError("");
    setCodeError("");
    try {
      const result = await securityRequest<SetupData>(token, "enroll/setup", {
        method: "POST",
        signal: request.signal,
      });
      if (!operation.isCurrent(request)) return;
      setSetup(result);
      setCode("");
      // Manual setup remains available even if local QR rendering fails.
      const image = await QRCode.toDataURL(result.otpauth_uri, {
        width: 220,
        margin: 2,
      }).catch(() => null);
      if (operation.isCurrent(request)) setQr(image);
    } catch (caught: unknown) {
      if (operation.isCurrent(request)) displayError(caught);
    } finally {
      if (operation.finish(request)) setBusy(false);
    }
  }

  async function confirmSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (operation.isLocked() || !setup || mustSignIn) return;
    const normalized = code.trim();
    if (!/^\d{6}$/.test(normalized)) {
      setCodeError("Enter all six digits from your authenticator.");
      codeInput.current?.focus();
      return;
    }
    const request = operation.begin();
    if (!request) return;
    setBusy(true);
    setError("");
    setCodeError("");
    try {
      const result = await securityRequest<Confirmation>(
        token,
        "enroll/verify",
        {
          method: "POST",
          signal: request.signal,
          body: JSON.stringify({ code: normalized }),
        },
      );
      if (!operation.isCurrent(request)) return;
      // Confirmation invalidates this token. Keep the receipt in memory
      // until the user explicitly finishes saving their recovery codes.
      setRecoveryCodes(result.recovery_codes);
      setSetup(null);
      setQr(null);
      setCode("");
    } catch (caught: unknown) {
      if (!operation.isCurrent(request)) return;
      if (caught instanceof AuthRequestError) {
        // The server may have enrolled the account even if its receipt was lost.
        setError(
          "Unable to confirm enrollment. Sign in again to check your security status. Contact an administrator if recovery codes were not received.",
        );
        setMustSignIn(true);
        setSetup(null);
        setQr(null);
        setCode("");
      } else if (
        caught instanceof SecurityRequestError &&
        caught.status === 400
      ) {
        setCodeError(caught.message);
        codeInput.current?.focus();
      } else displayError(caught);
    } finally {
      if (operation.finish(request)) setBusy(false);
    }
  }

  const content = (
    <section className="mx-auto w-full min-w-0 max-w-280 space-y-6 text-brand-text">
      <PageHeader
        title="Account security"
        subtitle="Protect your account with an authenticator app."
      />

      {restricted && !recoveryCodes && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950 sm:p-5">
          <ShieldCheck
            className="mt-0.5 size-5 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <div className="min-w-0 text-sm leading-6">
            <p className="font-semibold">Administrator setup required</p>
            <p className="mt-1">
              Complete two-factor enrollment and sign in again before using
              administrator features. This temporary setup session expires after
              15 minutes.
            </p>
          </div>
        </div>
      )}

      {recoveryCodes ? (
        <article className="space-y-5 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="size-6" aria-hidden="true" />
            </span>
            <h2
              ref={recoveryHeading}
              tabIndex={-1}
              className="text-xl font-bold tracking-tight outline-none sm:text-2xl"
            >
              Two-factor authentication enabled
            </h2>
          </div>

          <p className="text-sm leading-6 text-brand-text/80">
            Save these recovery codes somewhere secure. Each works once and this
            is the only time they will be displayed.
          </p>

          <ul
            aria-label="Recovery codes"
            className="grid min-w-0 gap-2.5 rounded-xl border border-brand-border bg-brand-surface p-4 font-mono text-sm min-[360px]:grid-cols-2"
          >
            {recoveryCodes.map((value) => (
              <li
                key={value}
                className="rounded-lg bg-white px-3 py-1.5 text-center font-semibold tracking-wider text-brand-text shadow-2xs wrap-anywhere"
              >
                {value}
              </li>
            ))}
          </ul>

          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm font-medium text-brand-text">
            <input
              type="checkbox"
              checked={saved}
              onChange={(event) => setSaved(event.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-brand-primary"
            />
            <span>I have saved my recovery codes securely.</span>
          </label>

          <p className="text-sm text-brand-text/70">
            Your previous session has been invalidated. Sign in with your
            password and authenticator to continue.
          </p>

          <div className="pt-1">
            <button
              type="button"
              className={primary}
              disabled={!saved}
              onClick={logout}
            >
              Sign in again
            </button>
          </div>
        </article>
      ) : (
        <article
          className="min-w-0 space-y-5 rounded-2xl border border-brand-border/80 bg-white p-6 shadow-sm sm:p-8"
          aria-busy={loading || busy}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border/80 pb-4">
            <div className="space-y-1">
              <h2 className="text-xl font-bold tracking-tight text-brand-text">
                Two-factor authentication (TOTP)
              </h2>
              <p className="text-sm text-brand-text/70">
                Manage time-based one-time password protection for your
                sign-ins.
              </p>
            </div>
            <button
              type="button"
              className={primary}
              onClick={logout}
              disabled={busy}
            >
              <LogOut className="size-4 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>

          {loading && (
            <p role="status" className="text-sm text-brand-text/70">
              Checking security settings...
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 wrap-anywhere"
            >
              {error}
            </div>
          )}

          {mustSignIn ? (
            <button type="button" className={primary} onClick={logout}>
              Sign in again
            </button>
          ) : !loading && !status ? (
            <button type="button" className={secondary} onClick={retryStatus}>
              Retry
            </button>
          ) : (
            !loading &&
            status && (
              <>
                {!status.configured && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                    Two-factor authentication is not configured for this
                    deployment. Contact the platform administrator to configure
                    MFA before proceeding.
                  </div>
                )}

                {status.enrolled ? (
                  <div
                    role="status"
                    className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5 text-sm text-emerald-900"
                  >
                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-emerald-700"
                    />
                    <span>
                      Two-factor authentication is enabled. Your authenticator
                      and unused recovery codes protect future sign-ins.
                    </span>
                  </div>
                ) : !status.available ? (
                  <p className="text-sm text-brand-text/70">
                    Enrollment is not available for your current role.
                  </p>
                ) : !setup ? (
                  <div className="space-y-4">
                    <p className="text-sm leading-6 text-brand-text/80">
                      {status.mandatory
                        ? "Two-factor enrollment is required for administrators."
                        : "Add a second factor to your account."}{" "}
                      Use an authenticator app to generate your sign-in codes.
                    </p>
                    <div>
                      <button
                        type="button"
                        onClick={() => void startSetup()}
                        disabled={busy || !status.configured}
                        className={primary}
                      >
                        {busy
                          ? "Preparing setup..."
                          : "Set up two-factor authentication"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="space-y-4 rounded-xl border border-brand-border bg-brand-surface/60 p-5 lg:col-span-6">
                      <h3 className="text-base font-bold text-brand-text">
                        1. Add the account to your authenticator
                      </h3>
                      {qr && (
                        // The QR is generated in memory from the account's enrollment URI.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={qr}
                          alt="QR code containing your two-factor enrollment details"
                          width={220}
                          height={220}
                          className="mx-auto h-auto max-w-full rounded-xl border border-brand-border bg-white p-2 shadow-2xs"
                        />
                      )}
                      <details
                        open={!qr}
                        className="min-w-0 rounded-xl border border-brand-border bg-white p-3.5"
                      >
                        <summary className="cursor-pointer text-sm font-semibold text-brand-primary">
                          Enter the setup key manually
                        </summary>
                        <code className="mt-2.5 block break-all rounded-lg border border-brand-border/70 bg-brand-surface px-3 py-2 text-xs font-medium text-brand-text">
                          {setup.secret}
                        </code>
                      </details>
                      <p className="text-xs leading-5 text-brand-text/70">
                        Keep the setup key private. Anyone with it can generate
                        your authenticator codes.
                      </p>
                    </div>

                    <div className="space-y-4 rounded-xl border border-brand-border bg-brand-surface/60 p-5 lg:col-span-6">
                      <h3 className="text-base font-bold text-brand-text">
                        2. Verify your authenticator
                      </h3>
                      <form
                        onSubmit={(event) => void confirmSetup(event)}
                        noValidate
                        className="space-y-4"
                      >
                        <div className="space-y-1.5">
                          <label
                            className="block text-sm font-semibold text-brand-text"
                            htmlFor="enroll-code"
                          >
                            Authenticator code
                          </label>
                          <input
                            ref={codeInput}
                            id="enroll-code"
                            name="enroll-code"
                            value={code}
                            onChange={(event) => {
                              setCode(event.target.value);
                              setCodeError("");
                            }}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            disabled={busy}
                            aria-invalid={Boolean(codeError)}
                            aria-describedby={
                              codeError ? "enroll-code-error" : undefined
                            }
                            className="min-h-11 w-full min-w-0 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base text-brand-text focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
                          />
                          {codeError && (
                            <p
                              id="enroll-code-error"
                              role="alert"
                              className="text-sm text-red-700"
                            >
                              {codeError}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                          <button
                            type="submit"
                            className={primary}
                            disabled={busy}
                          >
                            {busy ? "Verifying..." : "Confirm enrollment"}
                          </button>
                          <button
                            type="button"
                            className={secondary}
                            disabled={busy}
                            onClick={() => {
                              setSetup(null);
                              setQr(null);
                              setCode("");
                              setCodeError("");
                              setError("");
                            }}
                          >
                            Cancel setup
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}
              </>
            )
          )}
        </article>
      )}
    </section>
  );

  if (restricted) {
    return (
      <div className="min-h-screen bg-brand-surface px-4 py-6 text-brand-text sm:px-6 lg:px-8 lg:py-7">
        {content}
      </div>
    );
  }

  return content;
}

export default function SecurityScreen() {
  const { token, ready } = useDemoSession();
  const { logout } = useAuth();
  if (!ready || !token)
    return (
      <p role="status" className="p-6 text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  return <SecurityWorkspace key={token} token={token} logout={logout} />;
}
