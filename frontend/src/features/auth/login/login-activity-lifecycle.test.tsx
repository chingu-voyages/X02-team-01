import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginForm from "./LoginForm";

const { setToken } = vi.hoisted(() => ({ setToken: vi.fn() }));
vi.mock("../AuthProvider", () => ({
  useAuth: () => ({ token: null, ready: true, setToken }),
}));

function loginRoute(mode: "visible" | "hidden") {
  return <Activity mode={mode}><LoginForm /></Activity>;
}

function fillCredentials(email: string) {
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: email },
  });
  fireEvent.change(screen.getByLabelText("Password", { exact: true }), {
    target: { value: "FixturePassword123!" },
  });
}

function successfulLogin(token: string, role: "learner" | "contributor") {
  return new Response(JSON.stringify({ access_token: token, learner: { role } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  setToken.mockReset();
  setToken.mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("authentication route Activity lifecycle", () => {
  it("unlocks retained login controls and ignores an old response after a new sign-in", async () => {
    let resolveFirst!: (response: Response) => void;
    const fetchMock = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => {
        resolveFirst = resolve;
      }))
      .mockResolvedValueOnce(successfulLogin("new-token", "contributor"));
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(loginRoute("visible"));
    fillCredentials("first@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("button", { name: "Signing in..." })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => { rerender(loginRoute("hidden")); });
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => { rerender(loginRoute("visible")); });

    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByLabelText("Password", { exact: true })).toHaveValue("");
    expect(screen.getByLabelText("Email address")).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fillCredentials("second@example.com");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    });
    expect(setToken).toHaveBeenCalledExactlyOnceWith("new-token", "/admin/questions");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => { resolveFirst(successfulLogin("old-token", "learner")); });
    expect(setToken).toHaveBeenCalledExactlyOnceWith("new-token", "/admin/questions");
  });

  it("abandons a pending MFA verification and returns to fresh credentials on reveal", async () => {
    let resolveVerification!: (response: Response) => void;
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        access_token: "challenge-token",
        mfa_required: true,
        challenge_id: "challenge-id",
      }), { status: 200 }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => {
        resolveVerification = resolve;
      }));
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(loginRoute("visible"));
    fillCredentials("staff@example.com");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    });
    fireEvent.change(screen.getByLabelText("Authenticator code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(screen.getByRole("button", { name: "Verifying..." })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => { rerender(loginRoute("hidden")); });
    expect(fetchMock.mock.calls[1][1]?.signal?.aborted).toBe(true);
    await act(async () => { rerender(loginRoute("visible")); });

    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.queryByLabelText("Authenticator code")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Password", { exact: true })).toHaveValue("");
    await act(async () => { resolveVerification(successfulLogin("stale-staff-token", "contributor")); });
    expect(setToken).not.toHaveBeenCalled();
  });
});
