"use client";

import FormInput from "@/components/ui/FormInput";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useLayoutEffect, useState } from "react";
import { useAuthOperation } from "../useAuthOperation";
import { useAuth } from "../AuthProvider";
import {
  AuthRequestError,
  authErrorMessage,
  requestAuth,
} from "./auth-request";

type UserRole = "learner" | "contributor" | "administrator";

type LoginResponse = {
  mfa_required?: boolean;
  mfa_enrollment_required?: boolean;
  challenge_id?: string;
  access_token: string;
  token_type: "bearer";
  learner: {
    id: string;
    email: string;
    fullName: string;
    role: UserRole;
    is_verified: boolean;
    status: "pending_verification" | "verified";
    created_at: string;
  };
};

function parseLoginResponse(
  data: unknown,
  allowChallenge: boolean,
): LoginResponse {
  if (data === null || typeof data !== "object") {
    throw new Error("Invalid authentication response");
  }
  const result = data as Partial<LoginResponse>;
  if (typeof result.access_token !== "string" || !result.access_token.trim()) {
    throw new Error("Invalid authentication response");
  }
  if (result.mfa_required === true) {
    if (
      !allowChallenge ||
      typeof result.challenge_id !== "string" ||
      !result.challenge_id.trim()
    ) {
      throw new Error("Invalid authentication challenge");
    }
    return result as LoginResponse;
  }
  const role = result.learner?.role;
  if (
    role !== "learner" &&
    role !== "contributor" &&
    role !== "administrator"
  ) {
    throw new Error("Invalid authentication role");
  }
  return result as LoginResponse;
}

export default function LoginForm() {
  const session = useAuth();
  return <LoginFormSession key={session.token ?? "guest"} {...session} />;
}

function LoginFormSession({
  setToken,
  ready,
  token,
}: ReturnType<typeof useAuth>) {
  const operation = useAuthOperation(token, ready);

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isSlow, setIsSlow] = useState(false);

  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationPending, setVerificationPending] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{
    tone: "status" | "error";
    message: string;
  } | null>(null);
  const isBusy = isSubmitting || isResending;

  // JHEP-109: the second-factor phase — when the password stage
  // returns mfa_required, the form flips into the TOTP challenge and
  // holds the 5-minute challenge token until verification succeeds.
  const [mfaChallenge, setMfaChallenge] = useState<{
    token: string;
    challengeId: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [mfaSubmitting, setMfaSubmitting] = useState(false);

  // Next.js Cache Components can hide this route without unmounting its
  // state. The operation hook aborts requests on hide; reset the retained
  // form at the same boundary so no abandoned request owns its controls.
  // Discard credentials and MFA challenges instead of restoring stale ones.
  useLayoutEffect(() => {
    return () => {
      setFormData({ email: "", password: "" });
      setErrors({});
      setTouched({});
      setIsSubmitting(false);
      setIsSlow(false);
      setAuthError(null);
      setVerificationPending(false);
      setIsResending(false);
      setResendFeedback(null);
      setMfaChallenge(null);
      setMfaCode("");
      setUseRecovery(false);
      setMfaSubmitting(false);
    };
  }, []);

  function completeSignIn(token: string, destination: string) {
    if (setToken(token, destination) === false) {
      // An MFA challenge may already have been consumed; start a fresh sign-in.
      setMfaChallenge(null);
      setMfaCode("");
      setUseRecovery(false);
      throw new AuthRequestError(
        "Your browser could not save your sign-in session. Allow session storage and try signing in again.",
      );
    }
  }

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));

    if (errors[name]) {
      setErrors((previous) => ({
        ...previous,
        [name]: "",
      }));
    }

    if (authError) {
      setAuthError(null);
    }
    if (name === "email") {
      setVerificationPending(false);
      setResendFeedback(null);
    }
  };

  const handleBlur = (field: string) => {
    setTouched((previous) => ({
      ...previous,
      [field]: true,
    }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || operation.isLocked()) return;

    setTouched({
      email: true,
      password: true,
    });

    const newErrors: Record<string, string> = {};

    if (!formData.email.trim()) {
      newErrors.email = "Email is required.";
    }

    if (!formData.password.trim()) {
      newErrors.password = "Password is required.";
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const request = operation.begin();
    if (!request) return;

    setIsSubmitting(true);
    setIsSlow(false);
    setAuthError(null);
    setVerificationPending(false);
    setResendFeedback(null);

    try {
      const { response, data } = await requestAuth(
        "/api/v1/auth/login",
        {
          method: "POST",
          signal: request.signal,
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: formData.email.trim(),
            password: formData.password,
          }),
        },
        () => {
          if (operation.isCurrent(request)) setIsSlow(true);
        },
      );
      if (!operation.isCurrent(request)) return;

      if (!response.ok) {
        const detail =
          data && typeof data === "object" && "detail" in data
            ? data.detail
            : null;
        if (
          response.status === 403 &&
          detail &&
          typeof detail === "object" &&
          "code" in detail &&
          detail.code === "ACCOUNT_NOT_VERIFIED"
        ) {
          setVerificationPending(true);
          setAuthError("Verify your email before signing in.");
          return;
        }
        let message = "Invalid email or password.";

        if (data !== null && typeof data === "object") {
          if ("message" in data && typeof data.message === "string") {
            message = data.message;
          } else if (
            "detail" in data &&
            data.detail !== null &&
            typeof data.detail === "object" &&
            "message" in data.detail &&
            typeof data.detail.message === "string"
          ) {
            message = data.detail.message;
          }
        }

        throw new AuthRequestError(message);
      }

      const loginData = parseLoginResponse(data, true);

      // JHEP-109: the password stage passed but the second factor is
      // required — flip into the challenge phase; NO session yet.
      if (loginData.mfa_required && loginData.challenge_id) {
        setMfaChallenge({
          token: loginData.access_token,
          challengeId: loginData.challenge_id,
        });
        return;
      }

      const isStaff =
        loginData.learner.role === "administrator" ||
        loginData.learner.role === "contributor";

      // The login response declares the enrollment-only scope. A failed
      // status probe must never turn restricted access into normal access.
      if (loginData.mfa_enrollment_required) {
        completeSignIn(loginData.access_token, "/account/security");
        return;
      }

      const destination = isStaff ? "/admin/questions" : "/categories";

      completeSignIn(loginData.access_token, destination);
    } catch (error) {
      if (operation.isCurrent(request)) setAuthError(authErrorMessage(error));
    } finally {
      if (operation.finish(request)) {
        setIsSlow(false);
        setIsSubmitting(false);
      }
    }
  };

  const handleResendVerification = async () => {
    if (!ready || operation.isLocked()) return;
    const email = formData.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setTouched((previous) => ({ ...previous, email: true }));
      setErrors((previous) => ({
        ...previous,
        email: "Enter a valid email address to request a verification link.",
      }));
      return;
    }

    const request = operation.begin();
    if (!request) return;
    setIsResending(true);
    setIsSlow(false);
    setResendFeedback(null);
    try {
      const { response } = await requestAuth(
        "/api/v1/auth/resend-verification",
        {
          method: "POST",
          signal: request.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        },
        () => {
          if (operation.isCurrent(request)) setIsSlow(true);
        },
      );
      if (!operation.isCurrent(request)) return;
      if (response.status === 429) {
        setResendFeedback({
          tone: "error",
          message: "Too many requests. Please wait before requesting another link.",
        });
      } else if (!response.ok) {
        setResendFeedback({
          tone: "error",
          message: "Unable to request a verification email. Please try again.",
        });
      } else {
        setResendFeedback({
          tone: "status",
          message:
            "Request received. If your account needs verification, check your inbox and spam folder. If you have already verified your email, try signing in.",
        });
      }
    } catch (error) {
      if (operation.isCurrent(request)) {
        setResendFeedback({ tone: "error", message: authErrorMessage(error) });
      }
    } finally {
      if (operation.finish(request)) {
        setIsSlow(false);
        setIsResending(false);
      }
    }
  };

  // JHEP-109: the second-factor challenge screen — the password stage
  // passed; the account requires TOTP (or a recovery code).
  const handleMfaVerify = async () => {
    if (!ready || !mfaChallenge || mfaSubmitting || !mfaCode.trim()) return;
    const request = operation.begin();
    if (!request) return;
    setMfaSubmitting(true);
    setIsSlow(false);
    setAuthError(null);
    try {
      const { response, data } = await requestAuth(
        "/api/v1/auth/mfa/verify",
        {
          method: "POST",
          signal: request.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${mfaChallenge.token}`,
          },
          body: JSON.stringify({
            code: mfaCode.trim(),
            recovery_code: useRecovery,
          }),
        },
        () => {
          if (operation.isCurrent(request)) setIsSlow(true);
        },
      );
      if (!operation.isCurrent(request)) return;
      if (!response.ok) {
        let message = "That code didn't work.";
        if (data !== null && typeof data === "object") {
          const record = data as { message?: unknown; detail?: unknown };
          if (typeof record.message === "string") {
            message = record.message;
          } else if (
            record.detail !== null &&
            typeof record.detail === "object" &&
            "message" in (record.detail as Record<string, unknown>) &&
            typeof (record.detail as Record<string, unknown>).message ===
              "string"
          ) {
            message = (record.detail as Record<string, unknown>)
              .message as string;
          }
        }
        setAuthError(message);
        return;
      }
      const loginData = parseLoginResponse(data, false);
      if (loginData.mfa_enrollment_required) {
        completeSignIn(loginData.access_token, "/account/security");
        return;
      }
      const isStaff =
        loginData.learner.role === "administrator" ||
        loginData.learner.role === "contributor";
      completeSignIn(
        loginData.access_token,
        isStaff ? "/admin/questions" : "/categories",
      );
    } catch (error) {
      if (operation.isCurrent(request)) setAuthError(authErrorMessage(error));
    } finally {
      if (operation.finish(request)) {
        setIsSlow(false);
        setMfaSubmitting(false);
      }
    }
  };

  if (mfaChallenge) {
    return (
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-brand-text">
          Two-factor verification
        </h2>
        <p className="mt-2 text-sm text-brand-text/70">
          Enter the 6-digit code from your authenticator app
          {useRecovery ? " or paste a recovery code" : ""}.
        </p>

        {authError && (
          <div
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            role="alert"
          >
            {authError}
          </div>
        )}

        {isSlow && (
          <p
            role="status"
            className="mt-4 rounded-xl border border-brand-border bg-brand-accent-tint px-4 py-3 text-sm text-brand-text"
          >
            This is taking longer than expected. We are still connecting to the
            server.
          </p>
        )}

        <form
          onSubmit={(event: React.FormEvent) => {
            event.preventDefault();
            void handleMfaVerify();
          }}
          className="mt-5 space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="mfa-code"
              className="block text-sm font-semibold text-brand-text"
            >
              {useRecovery ? "Recovery code" : "Authenticator code"}
            </label>
            <input
              id="mfa-code"
              name="mfa-code"
              type="text"
              inputMode={useRecovery ? "text" : "numeric"}
              autoComplete="one-time-code"
              value={mfaCode}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setMfaCode(event.target.value)
              }
              required
              disabled={mfaSubmitting}
              className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm text-brand-text focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
            />
          </div>

          <button
            type="submit"
            disabled={mfaSubmitting}
            className="min-h-11 w-full cursor-pointer rounded-full bg-brand-accent px-7 py-2.5 text-sm font-semibold text-brand-text shadow-xs transition-colors hover:bg-brand-accent-tint disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {mfaSubmitting ? "Verifying..." : "Verify"}
          </button>
        </form>

        <button
          type="button"
          disabled={mfaSubmitting}
          onClick={() => {
            if (operation.isLocked()) return;
            setUseRecovery((previous) => !previous);
            setMfaCode("");
            setAuthError(null);
          }}
          className="mt-4 cursor-pointer text-sm font-medium text-brand-text/75 underline-offset-4 hover:text-brand-text hover:underline"
        >
          {useRecovery
            ? "Use an authenticator code instead"
            : "Lost your device? Use a recovery code"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 text-brand-text">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight text-brand-text">
          Sign in to your account
        </h2>
        <p className="text-sm text-brand-text/70">
          Enter your credentials to continue.
        </p>
      </div>

      {verificationPending ? (
        <div
          className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="alert"
        >
          <p className="font-semibold">Verify your email before signing in.</p>
          <p>
            Your account is awaiting verification. If you did not receive a
            link or it no longer works, request a new email below.
          </p>
        </div>
      ) : authError ? (
        <div
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          role="alert"
        >
          {authError}
        </div>
      ) : null}

      {isSlow && (
        <p
          role="status"
          className="rounded-xl border border-brand-border bg-brand-accent-tint px-4 py-3 text-sm text-brand-text"
        >
          This is taking longer than expected. We are still connecting to the
          server.
        </p>
      )}

      {!ready && (
        <p role="status" className="text-sm text-brand-text/70">
          Preparing sign-in…
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FormInput
          label="Email address"
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="you@example.com"
          value={formData.email}
          disabled={!ready || isBusy}
          onChange={handleChange}
          onBlur={() => handleBlur("email")}
          error={touched.email ? errors.email : undefined}
        />

        <FormInput
          label="Password"
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          passwordToggle
          placeholder="Enter your password"
          value={formData.password}
          disabled={!ready || isBusy}
          onChange={handleChange}
          onBlur={() => handleBlur("password")}
          error={touched.password ? errors.password : undefined}
        />

        <div className="pt-2">
          <Button
            type="submit"
            disabled={!ready || isBusy}
            className="min-h-11 w-full cursor-pointer rounded-full bg-brand-accent px-8 text-sm font-semibold text-brand-text shadow-xs transition-colors hover:bg-brand-accent-tint focus-visible:ring-2 focus-visible:ring-brand-accent disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {isSubmitting ? "Signing in..." : "Sign in"}
          </Button>
        </div>

        <div className="space-y-2 text-sm">
          <p className="text-brand-text/75">Need a new verification link?</p>
          <Button
            type="button"
            variant="outline"
            disabled={!ready || isBusy}
            onClick={() => void handleResendVerification()}
            className="min-h-11 w-full cursor-pointer rounded-full border-brand-border bg-white px-6 text-sm font-semibold text-brand-text hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-accent disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {isResending ? "Requesting email..." : "Resend verification email"}
          </Button>
          {resendFeedback && (
            <p
              role={resendFeedback.tone === "error" ? "alert" : "status"}
              className={
                resendFeedback.tone === "error"
                  ? "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  : "rounded-xl border border-brand-border bg-brand-surface px-4 py-3 text-sm text-brand-text"
              }
            >
              {resendFeedback.message}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-brand-border/80 pt-4 text-sm text-brand-text/75 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <Link
              href="/forgot-password"
              className="font-semibold text-brand-primary underline-offset-4 hover:underline"
            >
              Forgot your password?
            </Link>
          </p>
          <p>
            New to the platform?{" "}
            <Link
              href="/register"
              className="font-semibold text-brand-primary underline-offset-4 hover:underline"
            >
              Create an account
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
}
