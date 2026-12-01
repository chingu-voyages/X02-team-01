"use client";

import Card from "@/shared/components/ui/Card";
import { Button } from "@/shared/components/ui/button";
import FormInput from "@/shared/components/ui/FormInput";
import Link from "next/link";
import { useState } from "react";
import { useAuthOperation } from "../useAuthOperation";
import { AuthRequestError, authErrorMessage, requestAuth } from "../login/auth-request";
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

  const [errors, setErrors] = useState<
    Record<string, string>
  >({});

  const [touched, setTouched] = useState<
    Record<string, boolean>
  >({});

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [pendingEmail, setPendingEmail] =
    useState<string | null>(null);

  const [resendMessage, setResendMessage] =
    useState("");

  const handleChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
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

  const calculatePasswordStrength = (
    password: string,
  ) => {
    let score = 0;

    if (!password) {
      return 0;
    }

    if (password.length >= 8) {
      score += 1;
    }

    if (/[A-Z]/.test(password)) {
      score += 1;
    }

    if (/[0-9]/.test(password)) {
      score += 1;
    }

    if (/[^A-Za-z0-9]/.test(password)) {
      score += 1;
    }

    return score;
  };

  const passwordStrength =
    calculatePasswordStrength(
      formData.password,
    );

  const getStrengthLabel = (
    password: string,
    score: number,
  ) => {
    if (
      password.length > 0 &&
      password.length < 8
    ) {
      return {
        text: "Minimum 8 characters.",
        color: "bg-transparent",
      };
    }

    switch (score) {
      case 1:
        return {
          text: "Weak",
          color: "bg-red-500",
        };
      case 2:
        return {
          text: "Fair",
          color: "bg-yellow-500",
        };
      case 3:
        return {
          text: "Good",
          color: "bg-blue-500",
        };
      case 4:
        return {
          text: "Strong",
          color: "bg-green-500",
        };
      default:
        return {
          text: "",
          color: "bg-transparent",
        };
    }
  };

  const strengthInfo =
    getStrengthLabel(
      formData.password,
      passwordStrength,
    );

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (operation.isLocked()) return;

    setTouched({
      fullName: true,
      email: true,
      confirmEmail: true,
      password: true,
      confirmPassword: true,
    });

    const newErrors: Record<
      string,
      string
    > = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName =
        "Full name is required.";
    }

    if (!formData.email.trim()) {
      newErrors.email =
        "Email is required.";
    }

    if (
      formData.email !==
      formData.confirmEmail
    ) {
      newErrors.confirmEmail =
        "Email addresses do not match.";
    }

    if (!formData.password.trim()) {
      newErrors.password =
        "Password is required.";
    } else if (
      formData.password.length < 8
    ) {
      newErrors.password =
        "Password must be at least 8 characters.";
    } else if (
      !/[A-Z]/.test(formData.password)
    ) {
      newErrors.password =
        "Password must contain an uppercase letter.";
    } else if (
      !/[a-z]/.test(formData.password)
    ) {
      newErrors.password =
        "Password must contain a lowercase letter.";
    } else if (
      !/[0-9]/.test(formData.password)
    ) {
      newErrors.password =
        "Password must contain a digit.";
    }

    if (
      formData.password !==
      formData.confirmPassword
    ) {
      newErrors.confirmPassword =
        "Passwords do not match.";
    }

    if (
      Object.keys(newErrors).length > 0
    ) {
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
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            email: formData.email,
            fullName:
              formData.fullName,
            password:
              formData.password,
          }),
        },
        () => undefined,
      );
      if (!operation.isCurrent(request)) return;

      if (!response.ok) {
        throw new AuthRequestError(readAuthMessage(data) ?? "Registration failed");
      }

      setPendingEmail(
        formData.email,
      );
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
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            email: pendingEmail,
          }),
        },
        () => undefined,
      );
      if (!operation.isCurrent(request)) return;
      setResendMessage(
        readAuthMessage(data) || (response.ok
          ? "If the account exists and is unverified, a verification email has been sent."
          : "Unable to resend the email. Please try again."),
      );
    } catch (error) {
      if (operation.isCurrent(request)) setResendMessage(authErrorMessage(error));
    } finally {
      if (operation.finish(request)) setIsSubmitting(false);
    }
  }

  if (pendingEmail) {
    return (
      <Card aria-live="polite">
        <h2 className="text-xl font-semibold mb-2">
          Check your email
        </h2>

        <p className="text-sm text-gray-700">
          We sent a one-time verification
          link to{" "}
          <strong>{pendingEmail}</strong>.
          The link expires in 24 hours —
          click it to activate your account
          before signing in.
        </p>

        {resendMessage ? (
          <p
            className="mt-2 text-sm text-gray-600"
            role="status"
          >
            {resendMessage}
          </p>
        ) : null}

        <div className="flex gap-2 mt-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleResend}
            disabled={isSubmitting}
            className="hover:cursor-pointer py-5 px-4 text-base border border-gray-300 rounded-sm"
          >
            {isSubmitting
              ? "Sending..."
              : "Resend verification email"}
          </Button>
        </div>

        <p className="text-sm text-gray-600 mt-4">
          Already registered?{" "}
          <Link
            href="/login"
            className="text-primary hover:underline font-medium"
          >
            Sign in
          </Link>{" "}
          once your account is verified.
        </p>
      </Card>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4"
      noValidate
    >
      <FormInput
        label="Full name"
        id="fullName"
        name="fullName"
        type="text"
        placeholder="What is your name?"
        value={formData.fullName}
        disabled={isSubmitting}
        onChange={handleChange}
        onBlur={() =>
          handleBlur("fullName")
        }
        error={
          touched.fullName
            ? errors.fullName
            : undefined
        }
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
        onBlur={() =>
          handleBlur("email")
        }
        error={
          touched.email
            ? errors.email
            : undefined
        }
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
        onBlur={() =>
          handleBlur("confirmEmail")
        }
        error={
          touched.confirmEmail
            ? errors.confirmEmail
            : undefined
        }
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
          onBlur={() =>
            handleBlur("password")
          }
          error={
            touched.password
              ? errors.password
              : undefined
          }
        />

        {formData.password && (
          <div className="absolute right-10 top-9.5 flex items-center gap-1.5 pointer-events-none text-xs font-medium text-gray-500 bg-white px-1">
            <span
              className={`w-10 h-2 rounded-full ${strengthInfo.color}`}
            />
            <span>
              {strengthInfo.text}
            </span>
          </div>
        )}
        <p className="text-xs text-gray-500 mt-1">
          At least 8 characters, with an uppercase letter, a lowercase
          letter, and a digit.
        </p>
      </div>

      <FormInput
        label="Confirm password"
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        passwordToggle
        placeholder="Please confirm your password."
        value={
          formData.confirmPassword
        }
        disabled={isSubmitting}
        onChange={handleChange}
        onBlur={() =>
          handleBlur("confirmPassword")
        }
        error={
          touched.confirmPassword
            ? errors.confirmPassword
            : undefined
        }
      />

      <div className="flex flex-col gap-3">
        <Button
          type="submit"
          disabled={isSubmitting}
          className="self-start py-6 px-4 text-base hover:cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSubmitting
            ? "Creating account..."
            : "Create account"}
        </Button>

        <p className="text-sm text-gray-600">
          Already registered?{" "}
          <Link
            href="/login"
            className="text-primary hover:underline font-medium"
          >
            Sign in
          </Link>
        </p>
      </div>
    </form>
  );
}