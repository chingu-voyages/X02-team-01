"use client";

import { useLayoutEffect, useState } from "react";
import { useAuthOperation } from "../useAuthOperation";
import { authErrorMessage, requestAuth } from "../login/auth-request";
import { readAuthMessage } from "../auth-response";
import Link from "next/link";
import PageHeader from "@/components/layouts/PageHeader";

const recoverySteps = [
  "Enter the email address linked to your account",
  "Open the one-time reset link within 1 hour",
  "Choose a new password to secure your workspace",
];

// JHEP-124 AC1: the confirmation is generic — identical whether or not
// an account exists, so the form never reveals account existence.
export default function ForgotPasswordForm() {
  const operation = useAuthOperation(null, true);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [verificationRequested, setVerificationRequested] = useState(false);
  const isBusy = isSubmitting || isResending;

  useLayoutEffect(() => {
    return () => {
      setEmail("");
      setError(null);
      setIsSubmitting(false);
      setIsResending(false);
      setRequestSent(false);
      setVerificationRequested(false);
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (operation.isLocked()) return;
    setError(null);
    setVerificationRequested(false);

    if (!email.trim()) {
      setError("Enter the email you registered with");
      return;
    }

    const request = operation.begin();
    if (!request) return;
    setIsSubmitting(true);
    try {
      const { response, data } = await requestAuth(
        "/api/v1/auth/forgot-password",
        {
          method: "POST",
          signal: request.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim() }),
        },
        () => undefined,
      );
      if (!operation.isCurrent(request)) return;

      if (!response.ok && response.status !== 429) {
        setError("Something went wrong. Please try again.");
        return;
      }

      if (response.status === 429) {
        setError(
          readAuthMessage(data) ?? "Too many requests. Please wait a minute.",
        );
        return;
      }

      setRequestSent(true);
    } catch (caught: unknown) {
      if (operation.isCurrent(request)) setError(authErrorMessage(caught));
    } finally {
      if (operation.finish(request)) setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (operation.isLocked()) return;
    setError(null);
    setVerificationRequested(false);
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError("Enter a valid email address to request a verification link.");
      return;
    }
    const request = operation.begin();
    if (!request) return;
    setIsResending(true);
    try {
      const { response } = await requestAuth(
        "/api/v1/auth/resend-verification",
        {
          method: "POST",
          signal: request.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: address }),
        },
        () => undefined,
      );
      if (!operation.isCurrent(request)) return;
      if (response.status === 429) {
        setError("Too many requests. Please wait before requesting another link.");
      } else if (!response.ok) {
        setError("Unable to request a verification email. Please try again.");
      } else {
        setVerificationRequested(true);
      }
    } catch (caught: unknown) {
      if (operation.isCurrent(request)) setError(authErrorMessage(caught));
    } finally {
      if (operation.finish(request)) setIsResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-surface px-4 py-6 text-brand-text sm:px-6 lg:px-8 lg:py-7">
      <section className="mx-auto w-full max-w-280 space-y-6">
        <PageHeader
          title="Account recovery"
          subtitle="Request a password reset or email verification link for your account."
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <article className="flex flex-col justify-between rounded-2xl bg-[#14133d] bg-[radial-gradient(circle_at_85%_95%,rgba(108,102,226,0.32),transparent_52%),linear-gradient(180deg,#14133d_0%,#1d1c5e_55%,#282678_100%)] p-6 text-white shadow-sm sm:p-8 lg:col-span-5">
            <div>
              <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-secondary">
                Account Security
              </span>

              <h2 className="mt-4 text-2xl font-bold tracking-tight text-white">
                How recovery works
              </h2>
              <p className="mt-3 text-sm leading-6 text-white/80">
                For your protection, reset links can only be used once and
                automatically expire after 60 minutes.
              </p>

              <ul className="mt-6 space-y-3.5 text-sm text-white/90">
                {recoverySteps.map((step, index) => (
                  <li key={step} className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-accent text-xs font-bold text-brand-text">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 border-t border-white/15 pt-4 text-xs text-white/70">
              Your exam history and journal entries remain safely preserved.
            </div>
          </article>

          <article className="rounded-2xl border border-brand-border/80 bg-white p-6 text-brand-text shadow-sm sm:p-8 lg:col-span-7">
            {requestSent ? (
              <div className="space-y-4">
                <h2 className="text-2xl font-bold tracking-tight">
                  Check your email
                </h2>
                <p
                  role="status"
                  className="text-sm leading-6 text-brand-text/75"
                >
                  If an account exists for that email, a password-reset link is
                  on its way. It works once and expires in an hour.
                </p>
                <p className="border-t border-brand-border/80 pt-4 text-sm text-brand-text/75">
                  Didn&apos;t receive anything?{" "}
                  <button
                    type="button"
                    onClick={() => setRequestSent(false)}
                    className="cursor-pointer font-semibold text-brand-primary underline-offset-4 hover:underline"
                  >
                    Try again
                  </button>{" "}
                  or{" "}
                  <Link
                    href="/login"
                    className="font-semibold text-brand-primary underline-offset-4 hover:underline"
                  >
                    back to sign in
                  </Link>
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="space-y-1">
                  <h2 className="text-2xl font-bold tracking-tight">
                    Forgot your password?
                  </h2>
                  <p className="text-sm text-brand-text/70">
                    Enter your registered email address to reset your password
                    or request a new verification link.
                  </p>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  >
                    {error}
                  </p>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-email"
                      className="block text-sm font-semibold text-brand-text"
                    >
                      Email
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                        setEmail(event.target.value);
                        setError(null);
                        setVerificationRequested(false);
                      }}
                      autoComplete="email"
                      required
                      disabled={isBusy}
                      className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm text-brand-text focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
                    />
                  </div>

                  <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="min-h-11 w-full cursor-pointer rounded-full bg-brand-accent px-8 py-2.5 text-sm font-semibold text-brand-text shadow-xs transition-colors hover:bg-brand-accent-tint disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    >
                      {isSubmitting ? "Sending..." : "Send reset link"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleResendVerification()}
                      className="min-h-11 w-full cursor-pointer rounded-full border border-brand-border bg-white px-6 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-accent disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    >
                      {isResending ? "Requesting email..." : "Resend verification email"}
                    </button>
                  </div>
                  {verificationRequested && (
                    <p
                      role="status"
                      className="rounded-xl border border-brand-border bg-brand-surface px-4 py-3 text-sm text-brand-text"
                    >
                      Request received. If your account needs verification, check
                      your inbox and spam folder. If already verified, try signing in.
                    </p>
                  )}
                </form>

                <p className="border-t border-brand-border/80 pt-4 text-sm text-brand-text/75">
                  Remembered it?{" "}
                  <Link
                    href="/login"
                    className="font-semibold text-brand-primary underline-offset-4 hover:underline"
                  >
                    Back to sign in
                  </Link>
                </p>
              </div>
            )}
          </article>
        </div>
      </section>
    </div>
  );
}
