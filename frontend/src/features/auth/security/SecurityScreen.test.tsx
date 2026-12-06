import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import QRCode from "qrcode";

import SecurityScreen from "./SecurityScreen";
import { useAuth, useDemoSession } from "@/features/auth/AuthProvider";

const { mockLogout } = vi.hoisted(() => ({
  mockLogout: vi.fn(),
}));

vi.mock("@/features/auth/AuthProvider", () => ({
  useAuth: vi.fn(),
  useDemoSession: vi.fn(),
}));

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn(),
  },
}));

function makeJwt(claims: Record<string, unknown>): string {
  const payload = btoa(JSON.stringify(claims));
  return `header.${payload}.signature`;
}

function setSession(token: string | null, ready = true) {
  vi.mocked(useDemoSession).mockReturnValue({
    token,
    ready,
  } as ReturnType<typeof useDemoSession>);

  vi.mocked(useAuth).mockReturnValue({
    token,
    role: "administrator",
    ready,
    setToken: vi.fn(),
    logout: mockLogout,
  } as ReturnType<typeof useAuth>);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("SecurityScreen", () => {
  const standardToken = makeJwt({ role: "administrator" });
  const enrollmentToken = makeJwt({
    role: "administrator",
    mfa: "enrollment",
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setSession(standardToken, true);
    vi.mocked(QRCode.toDataURL).mockResolvedValue(
      "data:image/png;base64,mock-qr-code" as never,
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("waits until session state is ready before loading security settings", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    setSession(null, false);

    render(<SecurityScreen />);

    expect(screen.getByRole("status")).toHaveTextContent("Checking session...");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders PageHeader, enrolled status, and sign-out action for enrolled users", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        configured: true,
        available: true,
        mandatory: true,
        enrolled: true,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<SecurityScreen />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Account security" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/the job hackers · account/i)).toBeNull();

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        "Two-factor authentication is enabled.",
      );
    });

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it("shows the administrator setup banner and standalone shell for enrollment-only tokens", async () => {
    setSession(enrollmentToken, true);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          configured: true,
          available: true,
          mandatory: true,
          enrolled: false,
        }),
      ),
    );

    const { container } = render(<SecurityScreen />);

    expect(
      screen.getByText("Administrator setup required"),
    ).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass(
      "min-h-screen",
      "bg-brand-surface",
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Set up two-factor authentication",
        }),
      ).toBeEnabled();
    });
  });

  it("handles unconfigured deployment and unavailable role states", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          configured: false,
          available: true,
          mandatory: true,
          enrolled: false,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          configured: true,
          available: false,
          mandatory: false,
          enrolled: false,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(<SecurityScreen />);

    await waitFor(() => {
      expect(
        screen.getByText(/two-factor authentication is not configured/i),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: "Set up two-factor authentication" }),
    ).toBeDisabled();

    unmount();
    render(<SecurityScreen />);

    await waitFor(() => {
      expect(
        screen.getByText("Enrollment is not available for your current role."),
      ).toBeInTheDocument();
    });
  });

  it("completes the TOTP setup, validation, and recovery-code confirmation flow", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          configured: true,
          available: true,
          mandatory: true,
          enrolled: false,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          otpauth_uri:
            "otpauth://totp/JobHackers:admin@example.com?secret=JBSWY3DPEHPK3PXP",
          secret: "JBSWY3DPEHPK3PXP",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ message: "Invalid authenticator code." }, 400),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          recovery_codes: ["ABCD-1234", "EFGH-5678"],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<SecurityScreen />);

    const startButton = await screen.findByRole("button", {
      name: "Set up two-factor authentication",
    });
    await user.click(startButton);

    expect(
      await screen.findByAltText(
        "QR code containing your two-factor enrollment details",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();

    const codeInput = screen.getByLabelText("Authenticator code");
    const confirmButton = screen.getByRole("button", {
      name: "Confirm enrollment",
    });

    // Rejects non-6-digit codes client-side
    await user.type(codeInput, "123");
    await user.click(confirmButton);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter all six digits from your authenticator.",
    );
    expect(document.activeElement).toBe(codeInput);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Surfaces backend 400 validation error
    await user.clear(codeInput);
    await user.type(codeInput, "000000");
    await user.click(confirmButton);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid authenticator code.",
    );

    // Confirms valid 6-digit code and displays recovery codes
    await user.clear(codeInput);
    await user.type(codeInput, "654321");
    await user.click(confirmButton);

    expect(
      await screen.findByRole("heading", {
        name: "Two-factor authentication enabled",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("ABCD-1234")).toBeInTheDocument();
    expect(screen.getByText("EFGH-5678")).toBeInTheDocument();

    const signInAgainButton = screen.getByRole("button", {
      name: "Sign in again",
    });
    expect(signInAgainButton).toBeDisabled();

    await user.click(
      screen.getByLabelText("I have saved my recovery codes securely."),
    );
    expect(signInAgainButton).toBeEnabled();

    await user.click(signInAgainButton);
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it("allows retrying after a transient status failure and prompts re-auth on 401", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ message: "Service unavailable" }, 503),
      )
      .mockResolvedValueOnce(jsonResponse({ message: "Token expired" }, 401));
    vi.stubGlobal("fetch", fetchMock);

    render(<SecurityScreen />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to connect/i,
    );

    const retryButton = screen.getByRole("button", { name: "Retry" });
    await user.click(retryButton);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your security session has expired or changed. Sign in again to continue.",
    );

    await user.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it("aborts in-flight setup requests and resets state when the session token changes", async () => {
    let resolveSetup!: (response: Response) => void;
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          configured: true,
          available: true,
          mandatory: false,
          enrolled: false,
        }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveSetup = resolve;
          }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          configured: true,
          available: true,
          mandatory: false,
          enrolled: true,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(<SecurityScreen />);

    const startButton = await screen.findByRole("button", {
      name: "Set up two-factor authentication",
    });
    fireEvent.click(startButton);
    expect(
      screen.getByRole("button", { name: "Preparing setup..." }),
    ).toBeDisabled();

    // Rotate session token while setup is still pending
    const nextToken = makeJwt({ role: "administrator", sub: "next-user" });
    setSession(nextToken, true);
    rerender(<SecurityScreen />);

    expect(fetchMock.mock.calls[1][1]?.signal?.aborted).toBe(true);

    await act(async () => {
      resolveSetup(
        jsonResponse({
          otpauth_uri: "otpauth://totp/stale",
          secret: "STALESECRET",
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        "Two-factor authentication is enabled.",
      );
    });
    expect(screen.queryByText("STALESECRET")).toBeNull();
  });
});
