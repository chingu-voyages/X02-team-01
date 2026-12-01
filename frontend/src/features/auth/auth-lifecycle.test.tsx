import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RegisterForm from "./register/RegisterForm";
import SecurityScreen from "./security/SecurityScreen";
import { authTimeoutMs } from "./login/auth-request";

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("./AuthProvider", () => ({
  useAuth: () => ({ logout }),
  useDemoSession: () => ({ token: "staff-token", ready: true, role: "administrator" }),
}));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,AA==") } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function response(data: unknown) {
  return { ok: true, status: 200, json: async () => data };
}

describe("account lifecycle isolation", () => {
  it("locks registration and cancels its abandoned request", async () => {
    let resolveRequest!: (value: unknown) => void;
    const fetchMock = vi.fn((_url: string, _init: RequestInit) =>
      new Promise((resolve) => { resolveRequest = resolve; }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<RegisterForm />);
    for (const [label, value] of [
      ["Full name", "Test Learner"],
      ["Email address", "learner@example.com"],
      ["Confirm email", "learner@example.com"],
      ["Create password", "Example123"],
      ["Confirm password", "Example123"],
    ]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    const form = screen.getByRole("button", { name: "Create account" }).closest("form")!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Email address")).toBeDisabled();
    unmount();
    expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);
    await act(async () => resolveRequest(response({})));
  });

  it("cancels an in-flight MFA setup when leaving account security", async () => {
    const fetchMock = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(response({})))
      .mockResolvedValueOnce(response({ configured: true, available: true, mandatory: true, enrolled: false }))
      .mockImplementationOnce(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<SecurityScreen />);
    const setup = await screen.findByRole("button", { name: "Set up two-factor authentication" });
    fireEvent.click(setup);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(setup).toBeDisabled();
    unmount();
    expect(fetchMock.mock.calls[1][1].signal?.aborted).toBe(true);
  });

  it("bounds a stalled MFA status request and offers retry", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<SecurityScreen />);
    await act(async () => { await vi.advanceTimersByTimeAsync(authTimeoutMs); });
    expect(screen.getByRole("alert")).toHaveTextContent(/too long/i);
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  });
});
