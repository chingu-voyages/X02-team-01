import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ForgotPasswordForm from "./ForgotPasswordForm";
import ResetPasswordForm from "./ResetPasswordForm";
import { authTimeoutMs } from "../login/auth-request";

const fetchMock = vi.fn();

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("ForgotPasswordForm (JHEP-124 AC1)", () => {
  it("blocks duplicate reset emails and releases a stalled request", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    try {
      render(<ForgotPasswordForm />);
      const email = screen.getByLabelText("Email");
      fireEvent.change(email, { target: { value: "learner@example.com" } });
      const form = email.closest("form")!;
      act(() => {
        fireEvent.submit(form);
        fireEvent.submit(form);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(email).toBeDisabled();
      await act(async () => { await vi.advanceTimersByTimeAsync(authTimeoutMs); });
      expect(screen.getByRole("alert")).toHaveTextContent(/too long/i);
      expect(screen.getByRole("button", { name: "Send reset link" })).toBeEnabled();
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("shows the generic confirmation for any email", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        message:
          "If an account exists for that email, a password-reset link has been sent.",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Email"), "whoever@example.com");
    await user.click(screen.getByText("Send reset link"));

    await waitFor(() => {
      expect(screen.getByText("Check your email")).toBeTruthy();
    });
    expect(
      screen.getByText(
        "If an account exists for that email, a password-reset link is on its way. It works once and expires in an hour.",
      ),
    ).toBeTruthy();
  });

  it("surfaces the rate-limit message without revealing anything", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ message: "Wait 60 seconds before requesting another reset link" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Email"), "whoever@example.com");
    await user.click(screen.getByText("Send reset link"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(
        screen.getByText("Wait 60 seconds before requesting another reset link"),
      ).toBeTruthy();
    });
  });
});

describe("ResetPasswordForm (JHEP-124 AC2/AC3)", () => {
  it("discards the previous reset token's pending request and credentials", async () => {
    let resolveRequest!: (value: unknown) => void;
    fetchMock.mockImplementation(() => new Promise((resolve) => { resolveRequest = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    const { rerender } = render(<ResetPasswordForm token="first-token" />);
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "BrandNew123" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "BrandNew123" } });
    const form = screen.getByLabelText("New password").closest("form")!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    rerender(<ResetPasswordForm token="second-token" />);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => resolveRequest({ ok: true, status: 200, json: async () => ({}) }));
    expect(screen.queryByText("Password updated")).toBeNull();
    expect(screen.getByLabelText("New password")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Update password" })).toBeEnabled();
  });

  it("explains a missing token instead of rendering a form", () => {
    render(<ResetPasswordForm token="" />);

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Reset link missing")).toBeTruthy();
    expect(screen.queryByText("Choose a new password")).toBeNull();
  });

  it("rejects policy violations client-side before the request", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordForm token="some-token" />);

    await user.type(screen.getByLabelText("New password"), "weak");
    await user.type(screen.getByLabelText("Confirm new password"), "weak");
    await user.click(screen.getByText("Update password"));

    expect(
      screen.getByText("Password must contain at least 8 characters"),
    ).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits the token + new password and shows the confirmation", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ message: "Password updated." }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<ResetPasswordForm token="some-token" />);

    await user.type(screen.getByLabelText("New password"), "BrandNew123");
    await user.type(screen.getByLabelText("Confirm new password"), "BrandNew123");
    await user.click(screen.getByText("Update password"));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/auth/reset-password",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            token: "some-token",
            new_password: "BrandNew123",
          }),
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByText("Password updated")).toBeTruthy();
    });
    expect(screen.getByText("Sign in")).toBeTruthy();
  });

  it("surfaces the invalid/expired-link state from the backend", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        message: "This reset link is invalid",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<ResetPasswordForm token="dead-token" />);

    await user.type(screen.getByLabelText("New password"), "BrandNew123");
    await user.type(screen.getByLabelText("Confirm new password"), "BrandNew123");
    await user.click(screen.getByText("Update password"));

    await waitFor(() => {
      expect(screen.getByText("This reset link is invalid")).toBeTruthy();
    });
  });
});

describe("Verification recovery from account recovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requests verification without a password or claiming delivery", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ message: "A verification email has been sent." }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ForgotPasswordForm />);
    await userEvent.type(screen.getByLabelText("Email"), "pending@example.com");
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(await screen.findByText(/request received/i)).toBeInTheDocument();
    expect(screen.queryByText(/a verification email has been sent/i)).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/resend-verification",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "pending@example.com" }),
      }),
    );
  });

  it("blocks resend without a valid email address", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<ForgotPasswordForm />);
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles rate limiting without claiming an email was sent", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ detail: { code: "RATE_LIMITED" } }),
    }));
    render(<ForgotPasswordForm />);
    await userEvent.type(screen.getByLabelText("Email"), "pending@example.com");
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(await screen.findByText(/too many requests/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /resend verification email/i })).toBeEnabled();
  });

  it("shows a recoverable error when the resend service is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network unavailable")));
    render(<ForgotPasswordForm />);
    await userEvent.type(screen.getByLabelText("Email"), "pending@example.com");
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(await screen.findByText(/unable to connect/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /resend verification email/i })).toBeEnabled();
  });

  it("clears a resend notice when the email address changes", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ message: "Accepted" }),
    }));
    render(<ForgotPasswordForm />);
    const email = screen.getByLabelText("Email");
    await userEvent.type(email, "pending@example.com");
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(await screen.findByText(/request received/i)).toBeInTheDocument();
    await userEvent.clear(email);
    expect(screen.queryByText(/request received/i)).not.toBeInTheDocument();
  });

  it("prevents duplicate resends and password reset while a resend is pending", async () => {
    let resolveResponse!: (response: Response) => void;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      () => new Promise<Response>((resolve) => { resolveResponse = resolve; }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<ForgotPasswordForm />);
    const email = screen.getByLabelText("Email");
    await userEvent.type(email, "pending@example.com");
    const resend = screen.getByRole("button", { name: /resend verification email/i });
    act(() => {
      fireEvent.click(resend);
      fireEvent.click(resend);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(email).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send reset link" })).toBeDisabled();
    await act(async () => {
      resolveResponse(new Response(JSON.stringify({ message: "Accepted" }), { status: 200 }));
    });
    expect(await screen.findByText(/request received/i)).toBeInTheDocument();
    expect(email).toBeEnabled();
  });

  it("blocks verification resend while password reset is pending", async () => {
    let resolveResponse!: (response: Response) => void;
    const pendingFetch = vi.fn<typeof fetch>().mockImplementation(
      () => new Promise<Response>((resolve) => { resolveResponse = resolve; }),
    );
    vi.stubGlobal("fetch", pendingFetch);
    render(<ForgotPasswordForm />);
    await userEvent.type(screen.getByLabelText("Email"), "pending@example.com");
    const reset = screen.getByRole("button", { name: "Send reset link" });
    const resend = screen.getByRole("button", { name: /resend verification email/i });
    await userEvent.click(reset);
    expect(resend).toBeDisabled();
    fireEvent.click(resend);
    expect(pendingFetch).toHaveBeenCalledTimes(1);
    expect(pendingFetch).toHaveBeenCalledWith("/api/v1/auth/forgot-password", expect.anything());
    await act(async () => {
      resolveResponse(new Response(JSON.stringify({ message: "Accepted" }), { status: 200 }));
    });
    expect(await screen.findByText("Check your email")).toBeInTheDocument();
  });
});
