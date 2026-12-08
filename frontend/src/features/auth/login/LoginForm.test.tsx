import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import LoginForm from "./LoginForm";
import { authSlowMs, authTimeoutMs } from "./auth-request";

const mockSetToken = vi.fn();
let mockReady = true;

vi.mock("../AuthProvider", () => ({
  useAuth: () => ({
    setToken: mockSetToken,
    ready: mockReady,
  }),
}));

describe("LoginForm Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it(
    "renders email and password inputs and submit button",
    () => {
      render(<LoginForm />);

      expect(
        screen.getByLabelText(
          /email address/i,
        ),
      ).toBeInTheDocument();

      expect(
        screen.getByLabelText(/^password$/i),
      ).toBeInTheDocument();

      expect(
        screen.getByRole("button", {
          name: /^sign in$/i,
        }),
      ).toBeInTheDocument();
    },
  );

  it(
    "shows validation errors when submitting empty required fields",
    async () => {
      render(<LoginForm />);

      await userEvent.click(
        screen.getByRole("button", {
          name: /^sign in$/i,
        }),
      );

      await waitFor(() => {
        expect(
          screen.getByText(
            /email is required/i,
          ),
        ).toBeInTheDocument();

        expect(
          screen.getByText(
            /password is required/i,
          ),
        ).toBeInTheDocument();
      });
    },
  );

  it(
    "stores the learner token and redirects to categories",
    async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValue({
          ok: true,
          json: async () => ({
            access_token:
              "fake-jwt-token",
            token_type: "bearer",
            learner: {
              id: "learner-id",
              email:
                "learner@example.com",
              fullName:
                "Test Learner",
              role: "learner",
              is_verified: true,
              status: "verified",
              created_at:
                new Date().toISOString(),
            },
          }),
        });

      render(<LoginForm />);

      await userEvent.type(
        screen.getByLabelText(
          /email address/i,
        ),
        "learner@example.com",
      );

      await userEvent.type(
        screen.getByLabelText(
          /^password$/i,
        ),
        "Str0ngEn0ugh1",
      );

      await userEvent.click(
        screen.getByRole("button", {
          name: /^sign in$/i,
        }),
      );

      await waitFor(() => {
        expect(
          global.fetch,
        ).toHaveBeenCalledWith(
          "/api/v1/auth/login",
          expect.objectContaining({
            method: "POST",
            body: JSON.stringify({
              email:
                "learner@example.com",
              password:
                "Str0ngEn0ugh1",
            }),
          }),
        );

        expect(
          mockSetToken,
        ).toHaveBeenCalledWith(
          "fake-jwt-token",
          "/categories",
        );
      });
    },
  );

  it(
    "stores the administrator token and redirects to the admin question bank",
    async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValue({
          ok: true,
          json: async () => ({
            access_token:
              "admin-jwt-token",
            token_type: "bearer",
            learner: {
              id: "admin-id",
              email:
                "admin@example.com",
              fullName:
                "Admin User",
              role: "administrator",
              is_verified: true,
              status: "verified",
              created_at:
                new Date().toISOString(),
            },
          }),
        });

      render(<LoginForm />);

      await userEvent.type(
        screen.getByLabelText(
          /email address/i,
        ),
        "admin@example.com",
      );

      await userEvent.type(
        screen.getByLabelText(
          /^password$/i,
        ),
        "AdminPassword123!",
      );

      await userEvent.click(
        screen.getByRole("button", {
          name: /^sign in$/i,
        }),
      );

      await waitFor(() => {
        expect(
          mockSetToken,
        ).toHaveBeenCalledWith(
          "admin-jwt-token",
          "/admin/questions",
        );
      });
    },
  );

  it(
    "redirects contributors to the admin question bank",
    async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValue({
          ok: true,
          json: async () => ({
            access_token:
              "contributor-token",
            token_type: "bearer",
            learner: {
              id: "contributor-id",
              email:
                "contributor@example.com",
              fullName:
                "Contributor User",
              role: "contributor",
              is_verified: true,
              status: "verified",
              created_at:
                new Date().toISOString(),
            },
          }),
        });

      render(<LoginForm />);

      await userEvent.type(
        screen.getByLabelText(
          /email address/i,
        ),
        "contributor@example.com",
      );

      await userEvent.type(
        screen.getByLabelText(
          /^password$/i,
        ),
        "Contributor123!",
      );

      await userEvent.click(
        screen.getByRole("button", {
          name: /^sign in$/i,
        }),
      );

      await waitFor(() => {
        expect(
          mockSetToken,
        ).toHaveBeenCalledWith(
          "contributor-token",
          "/admin/questions",
        );
      });
    },
  );

  it(
    "displays the backend message for invalid credentials",
    async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValue({
          ok: false,
          json: async () => ({
            code:
              "INVALID_CREDENTIALS",
            message:
              "Invalid email or password",
          }),
        });

      render(<LoginForm />);

      await userEvent.type(
        screen.getByLabelText(
          /email address/i,
        ),
        "wrong@example.com",
      );

      await userEvent.type(
        screen.getByLabelText(
          /^password$/i,
        ),
        "WrongPassword",
      );

      await userEvent.click(
        screen.getByRole("button", {
          name: /^sign in$/i,
        }),
      );

      await waitFor(() => {
        expect(
          screen.getByRole("alert"),
        ).toHaveTextContent(
          "Invalid email or password",
        );

        expect(
          mockSetToken,
        ).not.toHaveBeenCalled();
      });
    },
  );

  it(
    "displays verification guidance for an unverified account",
    async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValue({
          ok: false,
          status: 403,
          json: async () => ({
            detail: {
              code:
                "ACCOUNT_NOT_VERIFIED",
              message:
                "Verify your email before signing in.",
            },
          }),
        });

      render(<LoginForm />);

      await userEvent.type(
        screen.getByLabelText(
          /email address/i,
        ),
        "pending@example.com",
      );

      await userEvent.type(
        screen.getByLabelText(
          /^password$/i,
        ),
        "Password123!",
      );

      await userEvent.click(
        screen.getByRole("button", {
          name: /^sign in$/i,
        }),
      );

      await waitFor(() => {
        expect(
          screen.getByRole("alert"),
        ).toHaveTextContent(
          "Verify your email before signing in.",
        );

        expect(
          mockSetToken,
        ).not.toHaveBeenCalled();
      });
    },
  );
});

it("routes an enrollment-only administrator to Account Security", async () => {
  mockSetToken.mockClear();
  const mockFetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      access_token: "restricted-token",
      token_type: "bearer",
      mfa_enrollment_required: true,
      mfa_required: false,
      learner: { role: "administrator" },
    }),
  });
  global.fetch = mockFetch;
  render(<LoginForm />);
  await userEvent.type(screen.getByLabelText(/email address/i), "admin@example.com");
  await userEvent.type(screen.getByLabelText(/^password$/i), "AdminPassword123!");
  await userEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
  await waitFor(() => expect(mockSetToken).toHaveBeenCalledWith("restricted-token", "/account/security"));
  expect(mockFetch).toHaveBeenCalledTimes(1);
});


it("keeps login controls disabled until authentication state is ready", async () => {
  mockReady = false;
  const originalFetch = global.fetch;
  const mockFetch = vi.fn();
  global.fetch = mockFetch;

  try {
    const { rerender } = render(<LoginForm />);
    const email = screen.getByLabelText(/email address/i);
    const password = screen.getByLabelText(/^password$/i);
    const submit = screen.getByRole("button", { name: /^sign in$/i });

    expect(email).toBeDisabled();
    expect(password).toBeDisabled();
    expect(submit).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Preparing sign-in");
    await userEvent.click(submit);
    expect(mockFetch).not.toHaveBeenCalled();

    mockReady = true;
    rerender(<LoginForm />);

    expect(email).toBeEnabled();
    expect(password).toBeEnabled();
    expect(submit).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await userEvent.type(email, "learner@example.com");
    await userEvent.type(password, "ExamplePassword123!");
    expect(email).toHaveValue("learner@example.com");
    expect(password).toHaveValue("ExamplePassword123!");
  } finally {
    mockReady = true;
    global.fetch = originalFetch;
  }
});


describe("authentication request recovery", () => {
  async function fillLogin() {
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "learner@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: "ExamplePassword123!" },
    });
  }

  it("blocks duplicate login submissions and freezes the submitted credentials", async () => {
    const originalFetch = global.fetch;
    mockSetToken.mockClear();
    let resolveRequest!: (value: Response) => void;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      new Promise<Response>((resolve) => { resolveRequest = resolve; }),
    );
    global.fetch = fetchMock;
    try {
      render(<LoginForm />);
      await fillLogin();
      const submit = screen.getByRole("button", { name: /^sign in$/i });
      const form = submit.closest("form")!;
      act(() => {
        fireEvent.submit(form);
        fireEvent.submit(form);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText(/email address/i)).toBeDisabled();
      expect(screen.getByLabelText(/^password$/i)).toBeDisabled();
      await act(async () => resolveRequest(new Response(
        JSON.stringify({ message: "Invalid credentials" }), { status: 401 },
      )));
      expect(submit).toBeEnabled();
      expect(mockSetToken).not.toHaveBeenCalled();
    } finally { global.fetch = originalFetch; }
  });

  it("aborts an abandoned login and ignores its late successful response", async () => {
    const originalFetch = global.fetch;
    mockSetToken.mockClear();
    let resolveRequest!: (value: Response) => void;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      new Promise<Response>((resolve) => { resolveRequest = resolve; }),
    );
    global.fetch = fetchMock;
    try {
      const { unmount } = render(<LoginForm />);
      await fillLogin();
      fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
      unmount();
      expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
      await act(async () => resolveRequest(new Response(JSON.stringify({
        access_token: "abandoned-token", learner: { role: "learner" },
      }), { status: 200 })));
      expect(mockSetToken).not.toHaveBeenCalled();
    } finally { global.fetch = originalFetch; }
  });

  it("shows slow feedback, times out a stalled login, and permits a successful retry", async () => {
    vi.useFakeTimers();
    const originalFetch = global.fetch;
    mockSetToken.mockClear();
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce({
        ok: true, status: 200,
        json: async () => ({ access_token: "retry-token", learner: { role: "learner" } }),
      });
    global.fetch = fetchMock;
    try {
      render(<LoginForm />);
      await fillLogin();
      fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
      expect(screen.getByRole("button", { name: /signing in/i })).toBeDisabled();
      await act(async () => { await vi.advanceTimersByTimeAsync(authSlowMs); });
      expect(screen.getByRole("status")).toHaveTextContent(/taking longer/i);
      await act(async () => { await vi.advanceTimersByTimeAsync(authTimeoutMs - authSlowMs); });
      expect(screen.getByRole("alert")).toHaveTextContent(/too long/i);
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(mockSetToken).not.toHaveBeenCalled();
      expect(screen.getByLabelText(/email address/i)).toHaveValue("learner@example.com");
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^sign in$/i })); });
      expect(mockSetToken).toHaveBeenCalledWith("retry-token", "/categories");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      global.fetch = originalFetch;
      vi.useRealTimers();
    }
  });

  it.each([502, 503, 504])("reports service failure %s rather than invalid credentials", async (status) => {
    const originalFetch = global.fetch;
    mockSetToken.mockClear();
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status, json: async () => { throw new Error("non-JSON gateway"); } });
    try {
      render(<LoginForm />);
      await fillLogin();
      fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/unable to connect|too long/i);
      expect(screen.getByRole("button", { name: /^sign in$/i })).toBeEnabled();
      expect(mockSetToken).not.toHaveBeenCalled();
    } finally { global.fetch = originalFetch; }
  });

  it.each([
    { label: "Safari-style rejection", response: () => Promise.reject(new TypeError("The string did not match the expected pattern.")) },
    { label: "malformed response", response: () => Promise.resolve({ ok: true, status: 200, json: async () => ({ access_token: "token" }) }) },
    { label: "incomplete MFA challenge", response: () => Promise.resolve({ ok: true, status: 200, json: async () => ({ access_token: "token", mfa_required: true }) }) },
  ])("handles $label without exposing technical errors", async ({ response }) => {
    const originalFetch = global.fetch;
    mockSetToken.mockClear();
    global.fetch = vi.fn().mockImplementation(response);
    try {
      render(<LoginForm />);
      await fillLogin();
      fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/unable to connect/i);
      expect(screen.getByRole("button", { name: /^sign in$/i })).toBeEnabled();
      expect(mockSetToken).not.toHaveBeenCalled();
      expect(screen.queryByText(/expected pattern/i)).not.toBeInTheDocument();
    } finally { global.fetch = originalFetch; }
  });

  it("bounds a stalled MFA response body and restores verification controls", async () => {
    vi.useFakeTimers();
    const originalFetch = global.fetch;
    mockSetToken.mockClear();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ mfa_required: true, challenge_id: "challenge", access_token: "challenge-token" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: () => new Promise(() => {}) });
    global.fetch = fetchMock;
    try {
      render(<LoginForm />);
      await fillLogin();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^sign in$/i })); });
      fireEvent.change(screen.getByLabelText(/authenticator code/i), { target: { value: "123456" } });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^verify$/i })); });
      expect(screen.getByLabelText(/authenticator code/i)).toBeDisabled();
      expect(screen.getByRole("button", { name: /use a recovery code/i })).toBeDisabled();
      const verifyForm = screen.getByRole("button", { name: /verifying/i }).closest("form")!;
      await act(async () => {
        fireEvent.submit(verifyForm);
        fireEvent.submit(verifyForm);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await act(async () => { await vi.advanceTimersByTimeAsync(authTimeoutMs); });
      expect(screen.getByRole("alert")).toHaveTextContent(/too long/i);
      expect(screen.getByRole("button", { name: /^verify$/i })).toBeEnabled();
      expect(mockSetToken).not.toHaveBeenCalled();
      expect(fetchMock.mock.calls[1][1].signal.aborted).toBe(true);
    } finally {
      global.fetch = originalFetch;
      vi.useRealTimers();
    }
  });
});
it("explains a blocked browser session and allows another login attempt", async () => {
  mockSetToken.mockClear();
  mockSetToken.mockReturnValueOnce(false);
  const originalFetch = global.fetch;
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ access_token: "fixture-token", learner: { role: "learner" } }),
  });
  try {
    render(<LoginForm />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/email address/i), "learner@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "ExamplePassword123!");
    const submit = screen.getByRole("button", { name: /^sign in$/i });
    await user.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent("Your browser could not save your sign-in session");
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(mockSetToken).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  } finally {
    global.fetch = originalFetch;
  }
});


describe("Verification recovery from login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReady = true;
  });

  it("requests verification without a password or claiming delivery", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ message: "A verification email has been sent." }),
    });
    global.fetch = fetchMock;
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText(/email address/i), "pending@example.com");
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
    expect(mockSetToken).not.toHaveBeenCalled();
  });

  it("blocks resend without a valid email address", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;
    render(<LoginForm />);
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles rate limiting without claiming an email was sent", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ detail: { code: "RATE_LIMITED" } }),
    });
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText(/email address/i), "pending@example.com");
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(await screen.findByText(/too many requests/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /resend verification email/i })).toBeEnabled();
  });

  it("shows a recoverable error when the resend service is unavailable", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network unavailable"));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText(/email address/i), "pending@example.com");
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(await screen.findByText(/unable to connect/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /resend verification email/i })).toBeEnabled();
  });

  it("clears a resend notice when the email address changes", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ message: "Accepted" }),
    });
    render(<LoginForm />);
    const email = screen.getByLabelText(/email address/i);
    await userEvent.type(email, "pending@example.com");
    await userEvent.click(screen.getByRole("button", { name: /resend verification email/i }));
    expect(await screen.findByText(/request received/i)).toBeInTheDocument();
    await userEvent.clear(email);
    expect(screen.queryByText(/request received/i)).not.toBeInTheDocument();
  });

  it("prevents duplicate resends and sign-in while a resend is pending", async () => {
    let resolveResponse!: (response: Response) => void;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      () => new Promise<Response>((resolve) => { resolveResponse = resolve; }),
    );
    global.fetch = fetchMock;
    render(<LoginForm />);
    const email = screen.getByLabelText(/email address/i);
    await userEvent.type(email, "pending@example.com");
    const resend = screen.getByRole("button", { name: /resend verification email/i });
    act(() => {
      fireEvent.click(resend);
      fireEvent.click(resend);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(email).toBeDisabled();
    expect(screen.getByRole("button", { name: /^sign in$/i })).toBeDisabled();
    await act(async () => {
      resolveResponse(new Response(JSON.stringify({ message: "Accepted" }), { status: 200 }));
    });
    expect(await screen.findByText(/request received/i)).toBeInTheDocument();
    expect(email).toBeEnabled();
  });
});
