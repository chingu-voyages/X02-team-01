"use client";

import { Button } from "@/components/ui/button";
import FormInput from "@/components/ui/FormInput";
import Link from "next/link";
import { useState } from "react";
import { useAuthOperation } from "../useAuthOperation";
import {
  AuthRequestError,
  authErrorMessage,
  requestAuth,
} from "../login/auth-request";
import { readAuthMessage } from "../auth-response";

export default function RegisterForm() {
  const operation = useAuthOperation(null, true);
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    confirmEmail: "",
    password: "",
    confirmPassword: "",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState("");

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
  };

  const handleBlur = (field: string) => {
    setTouched((previous) => ({
      ...previous,
      [field]: true,
    }));
  };

  const calculatePasswordStrength = (password: string) => {
    let score = 0;
    if (!password) return 0;
    if (password.length >= 8) score += 1;
    if (/[A-Z]/.test(password)) score += 1;
    if (/[0-9]/.test(password)) score += 1;
    if (/[^A-Za-z0-9]/.test(password)) score += 1;
    return score;
  };

  const passwordStrength = calculatePasswordStrength(formData.password);

  const getStrengthLabel = (password: string, score: number) => {
    if (password.length > 0 && password.length < 8) {
      return {
        text: "Minimum 8 characters.",
        color: "bg-transparent",
      };
    }

    switch (score) {
      case 1:
        return { text: "Weak", color: "bg-red-500" };
      case 2:
        return { text: "Fair", color: "bg-yellow-500" };
      case 3:
        return { text: "Good", color: "bg-blue-500" };
      case 4:
        return { text: "Strong", color: "bg-green-500" };
      default:
        return { text: "", color: "bg-transparent" };
    }
  };

  const strengthInfo = getStrengthLabel(formData.password, passwordStrength);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (operation.isLocked()) return;

    setTouched({
      fullName: true,
      email: true,
      confirmEmail: true,
      password: true,
      confirmPassword: true,
    });

    const newErrors: Record<string, string> = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = "Full name is required.";
    }

    if (!formData.email.trim()) {
      newErrors.email = "Email is required.";
    }

    if (formData.email !== formData.confirmEmail) {
      newErrors.confirmEmail = "Email addresses do not match.";
    }

    if (!formData.password.trim()) {
      newErrors.password = "Password is required.";
    } else if (formData.password.length < 8) {
      newErrors.password = "Password must be at least 8 characters.";
    } else if (!/[A-Z]/.test(formData.password)) {
      newErrors.password = "Password must contain an uppercase letter.";
    } else if (!/[a-z]/.test(formData.password)) {
      newErrors.password = "Password must contain a lowercase letter.";
    } else if (!/[0-9]/.test(formData.password)) {
      newErrors.password = "Password must contain a digit.";
    }

    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = "Passwords do not match.";
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const request = operation.begin();
    if (!request) return;
    setIsSubmitting(true);

    try {
      const { response, data } = await requestAuth(
        "/api/v1/auth/register",
        {
          method: "POST",
          signal: request.signal,
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: formData.email,
            fullName: formData.fullName,
            password: formData.password,
          }),
        },
        () => undefined,
      );
      if (!operation.isCurrent(request)) return;

      if (!response.ok) {
        throw new AuthRequestError(
          readAuthMessage(data) ?? "Registration failed",
        );
      }

      setPendingEmail(formData.email);
    } catch (error) {
      if (operation.isCurrent(request)) {
        setErrors({ email: authErrorMessage(error) });
      }
    } finally {
      if (operation.finish(request)) setIsSubmitting(false);
    }
  };

  async function handleResend() {
    if (!pendingEmail) return;
    const request = operation.begin();
    if (!request) return;
    setIsSubmitting(true);
    setResendMessage("");

    try {
      const { response, data } = await requestAuth(
        "/api/v1/auth/resend-verification",
        {
          method: "POST",
          signal: request.signal,
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: pendingEmail,
          }),
        },
        () => undefined,
      );
      if (!operation.isCurrent(request)) return;
      setResendMessage(
        response.ok
          ? "Request received. If your account needs verification, check your inbox and spam folder."
          : response.status === 429
            ? "Too many requests. Please wait before requesting another link."
            : readAuthMessage(data) || "Unable to request the email. Please try again.",
      );
    } catch (error) {
      if (operation.isCurrent(request))
        setResendMessage(authErrorMessage(error));
    } finally {
      if (operation.finish(request)) setIsSubmitting(false);
    }
  }

  if (pendingEmail) {
    return (
      <div aria-live="polite" className="space-y-4 text-brand-text">
        <h2 className="text-xl font-bold tracking-tight">Check your email</h2>

        <p className="text-sm leading-6 text-brand-text/80">
          Your account has been created. A verification email was requested for{" "}
          <strong className="font-semibold text-brand-text">
            {pendingEmail}
          </strong>
          . Check your inbox and spam folder for the link. Click it to activate
          your account before signing in. If it does not arrive, request a
          new email below.
        </p>

        {resendMessage ? (
          <p
            className="rounded-xl border border-brand-border bg-brand-surface px-4 py-3 text-sm text-brand-text/85"
            role="status"
          >
            {resendMessage}
          </p>
        ) : null}

        <div className="pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={handleResend}
            disabled={isSubmitting}
            className="min-h-11 cursor-pointer rounded-full border-brand-border bg-white px-6 text-sm font-semibold text-brand-text hover:bg-brand-surface"
          >
            {isSubmitting ? "Sending..." : "Resend verification email"}
          </Button>
        </div>

        <p className="border-t border-brand-border/80 pt-4 text-sm text-brand-text/75">
          Already registered?{" "}
          <Link
            href="/login"
            className="font-semibold text-brand-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>{" "}
          once your account is verified.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormInput
        label="Full name"
        id="fullName"
        name="fullName"
        type="text"
        placeholder="What is your name?"
        value={formData.fullName}
        disabled={isSubmitting}
        onChange={handleChange}
        onBlur={() => handleBlur("fullName")}
        error={touched.fullName ? errors.fullName : undefined}
      />

      <FormInput
        label="Email address"
        id="email"
        name="email"
        type="email"
        placeholder="you@example.com"
        value={formData.email}
        disabled={isSubmitting}
        onChange={handleChange}
        onBlur={() => handleBlur("email")}
        error={touched.email ? errors.email : undefined}
      />

      <FormInput
        label="Confirm email"
        id="confirmEmail"
        name="confirmEmail"
        type="email"
        placeholder="Please confirm your email address."
        value={formData.confirmEmail}
        disabled={isSubmitting}
        onChange={handleChange}
        onBlur={() => handleBlur("confirmEmail")}
        error={touched.confirmEmail ? errors.confirmEmail : undefined}
      />

      <div className="relative">
        <FormInput
          label="Create password"
          id="password"
          name="password"
          type="password"
          passwordToggle
          placeholder="At least 8 characters"
          value={formData.password}
          disabled={isSubmitting}
          onChange={handleChange}
          onBlur={() => handleBlur("password")}
          error={touched.password ? errors.password : undefined}
        />

        {formData.password && (
          <div className="pointer-events-none absolute right-10 top-9.5 flex items-center gap-1.5 bg-white px-1 text-xs font-medium text-brand-text/65">
            <span className={`h-2 w-10 rounded-full ${strengthInfo.color}`} />
            <span>{strengthInfo.text}</span>
          </div>
        )}
        <p className="mt-1.5 text-xs text-brand-text/65">
          At least 8 characters, with an uppercase letter, a lowercase letter,
          and a digit.
        </p>
      </div>

      <FormInput
        label="Confirm password"
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        passwordToggle
        placeholder="Please confirm your password."
        value={formData.confirmPassword}
        disabled={isSubmitting}
        onChange={handleChange}
        onBlur={() => handleBlur("confirmPassword")}
        error={touched.confirmPassword ? errors.confirmPassword : undefined}
      />

      <div className="flex flex-col gap-4 pt-2">
        <Button
          type="submit"
          disabled={isSubmitting}
          className="min-h-11 w-full cursor-pointer rounded-full bg-brand-accent px-8 text-sm font-semibold text-brand-text shadow-xs transition-colors hover:bg-brand-accent-tint focus-visible:ring-2 focus-visible:ring-brand-accent disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:self-start"
        >
          {isSubmitting ? "Creating account..." : "Create account"}
        </Button>

        <p className="border-t border-brand-border/80 pt-4 text-sm text-brand-text/75">
          Already registered?{" "}
          <Link
            href="/login"
            className="font-semibold text-brand-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </form>
  );
}
