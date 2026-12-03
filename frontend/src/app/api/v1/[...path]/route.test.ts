import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  DELETE,
  GET,
  PATCH,
  POST,
  PUT,
} from "./route";


// A caller may export a custom backend (including the journal E2E port).
// Each unit test owns its configuration; restore the caller's value afterwards.
beforeEach(() => {
  vi.stubEnv("BACKEND_PROXY_TARGET", undefined);
});


afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});


function makeContext(
  segments: string[],
) {
  return {
    params: Promise.resolve({
      path: segments,
    }),
  };
}


describe(
  "same-origin API proxy",
  () => {
    it(
      "forwards to BACKEND_PROXY_TARGET at request time",
      async () => {
        vi.stubEnv("BACKEND_PROXY_TARGET", "https://backend.example.com");

        const fetchMock =
          vi.fn<typeof fetch>();

        fetchMock.mockResolvedValue(
          new Response(
            '{"ok":true}',
            {
              status: 200,
              headers: {
                "content-type":
                  "application/json",
              },
            },
          ),
        );

        vi.stubGlobal(
          "fetch",
          fetchMock,
        );

        const response =
          await GET(
            new Request(
              "http://frontend.test/api/v1/auth/login?next=/exams",
            ),
            makeContext([
              "auth",
              "login",
            ]),
          );

        expect(
          response.status,
        ).toBe(200);

        const call =
          fetchMock.mock.calls[0];

        if (!call) {
          throw new Error(
            "Expected upstream fetch to be called",
          );
        }

        const [
          calledUrl,
          calledInit,
        ] = call;

        expect(
          calledUrl,
        ).toBe(
          "https://backend.example.com/api/v1/auth/login?next=/exams",
        );

        expect(
          calledInit?.method,
        ).toBe("GET");
      },
    );


    it("forwards the question revision and preserves a conflict response", async () => {
      const revision = "version-1|2026-11-30T00:00:00.123456Z|pending|draft";
      const detail = { detail: "This question has changed" };
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json(detail, { status: 409 }));
      vi.stubGlobal("fetch", fetchMock);
      const response = await PATCH(new Request("http://frontend.test/api/v1/admin/questions/q1", {
        method: "PATCH",
        headers: { "X-Question-Edit-Revision": revision, "Content-Type": "application/json" },
        body: JSON.stringify({ question_text: "Updated" }),
      }), makeContext(["admin", "questions", "q1"]));
      expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("X-Question-Edit-Revision")).toBe(revision);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual(detail);
    });

    it(
      "falls back to port 8010 when BACKEND_PROXY_TARGET is unset",
      async () => {
        vi.stubEnv("BACKEND_PROXY_TARGET", undefined);

        const fetchMock =
          vi.fn<typeof fetch>();

        fetchMock.mockResolvedValue(
          new Response(
            null,
            {
              status: 204,
            },
          ),
        );

        vi.stubGlobal(
          "fetch",
          fetchMock,
        );

        await GET(
          new Request(
            "http://frontend.test/api/v1/exams",
          ),
          makeContext([
            "exams",
          ]),
        );

        const call =
          fetchMock.mock.calls[0];

        if (!call) {
          throw new Error(
            "Expected upstream fetch to be called",
          );
        }

        expect(
          call[0],
        ).toBe(
          "http://127.0.0.1:8010/api/v1/exams",
        );
      },
    );


    it(
      "normalizes whitespace, trailing slash, and accidental api prefix",
      async () => {
        vi.stubEnv("BACKEND_PROXY_TARGET", "  http://127.0.0.1:8010/api/v1/  ");

        const fetchMock =
          vi.fn<typeof fetch>();

        fetchMock.mockResolvedValue(
          new Response(
            null,
            {
              status: 204,
            },
          ),
        );

        vi.stubGlobal(
          "fetch",
          fetchMock,
        );

        await GET(
          new Request(
            "http://frontend.test/api/v1/categories",
          ),
          makeContext([
            "categories",
          ]),
        );

        const call =
          fetchMock.mock.calls[0];

        if (!call) {
          throw new Error(
            "Expected upstream fetch to be called",
          );
        }

        expect(
          call[0],
        ).toBe(
          "http://127.0.0.1:8010/api/v1/categories",
        );
      },
    );


    it.each([
      { target: undefined, expectedOrigin: "http://127.0.0.1:8010" },
      { target: "http://127.0.0.1:8020", expectedOrigin: "http://127.0.0.1:8020" },
    ])(
      "forwards POST bodies and drops hop-by-hop headers ($expectedOrigin)",
      async ({ target, expectedOrigin }) => {
        vi.stubEnv("BACKEND_PROXY_TARGET", target);

        const fetchMock =
          vi.fn<typeof fetch>();

        fetchMock.mockResolvedValue(
          new Response(
            '{"token":"abc"}',
            {
              status: 200,
              headers: {
                "content-type":
                  "application/json",
              },
            },
          ),
        );

        vi.stubGlobal(
          "fetch",
          fetchMock,
        );

        const request =
          new Request(
            "http://frontend.test/api/v1/auth/login",
            {
              method: "POST",
              headers: {
                "content-type":
                  "application/json",
                host:
                  "frontend.test",
                connection:
                  "keep-alive",
              },
              body: JSON.stringify({
                email:
                  "a@b.test",
                password:
                  "x",
              }),
            },
          );

        const response =
          await POST(
            request,
            makeContext([
              "auth",
              "login",
            ]),
          );

        expect(
          response.status,
        ).toBe(200);

        const call =
          fetchMock.mock.calls[0];

        if (!call) {
          throw new Error(
            "Expected upstream fetch to be called",
          );
        }

        const [
          calledUrl,
          calledInit,
        ] = call;

        expect(
          calledUrl,
        ).toBe(
          `${expectedOrigin}/api/v1/auth/login`,
        );

        expect(
          calledInit?.method,
        ).toBe(
          "POST",
        );

        const headers =
          new Headers(
            calledInit?.headers,
          );

        expect(
          headers.get(
            "content-type",
          ),
        ).toBe(
          "application/json",
        );

        expect(
          headers.get(
            "host",
          ),
        ).toBeNull();

        expect(
          headers.get(
            "connection",
          ),
        ).toBeNull();

        expect(
          calledInit?.body,
        ).toBeInstanceOf(
          ArrayBuffer,
        );
      },
    );


    it(
      "preserves multipart request content type",
      async () => {
        const fetchMock =
          vi.fn<typeof fetch>();

        fetchMock.mockResolvedValue(
          new Response(
            '{"ok":true}',
            {
              status: 200,
              headers: {
                "content-type":
                  "application/json",
              },
            },
          ),
        );

        vi.stubGlobal(
          "fetch",
          fetchMock,
        );

        const formData =
          new FormData();

        formData.append(
          "alt_text",
          "Question diagram",
        );

        formData.append(
          "file",
          new Blob(
            [
              "fake-image",
            ],
            {
              type:
                "image/png",
            },
          ),
          "diagram.png",
        );

        await POST(
          new Request(
            "http://frontend.test/api/v1/admin/questions/question-1/images",
            {
              method:
                "POST",
              body:
                formData,
            },
          ),
          makeContext([
            "admin",
            "questions",
            "question-1",
            "images",
          ]),
        );

        const call =
          fetchMock.mock.calls[0];

        if (!call) {
          throw new Error(
            "Expected upstream fetch to be called",
          );
        }

        const headers =
          new Headers(
            call[1]?.headers,
          );

        expect(
          headers.get(
            "content-type",
          ),
        ).toContain(
          "multipart/form-data",
        );
      },
    );


    it(
      "returns upstream status and headers",
      async () => {
        const fetchMock =
          vi.fn<typeof fetch>();

        fetchMock.mockResolvedValue(
          new Response(
            JSON.stringify({
              code:
                "INVALID_CREDENTIALS",
              message:
                "Invalid credentials",
            }),
            {
              status: 401,
              headers: {
                "content-type":
                  "application/json",
              },
            },
          ),
        );

        vi.stubGlobal(
          "fetch",
          fetchMock,
        );

        const response =
          await DELETE(
            new Request(
              "http://frontend.test/api/v1/auth/logout",
              {
                method:
                  "DELETE",
              },
            ),
            makeContext([
              "auth",
              "logout",
            ]),
          );

        expect(
          response.status,
        ).toBe(401);

        expect(
          response.headers.get(
            "content-type",
          ),
        ).toContain(
          "application/json",
        );

        await expect(
          response.json(),
        ).resolves.toMatchObject({
          code:
            "INVALID_CREDENTIALS",
        });
      },
    );


    it(
      "returns a useful 502 when FastAPI cannot be reached",
      async () => {
        const fetchMock =
          vi.fn<typeof fetch>();

        fetchMock.mockRejectedValue(
          new TypeError(
            "fetch failed",
          ),
        );

        vi.stubGlobal(
          "fetch",
          fetchMock,
        );

        const consoleError =
          vi.spyOn(
            console,
            "error",
          )
            .mockImplementation(
              () => undefined,
            );

        const response =
          await GET(
            new Request(
              "http://frontend.test/api/v1/categories",
            ),
            makeContext([
              "categories",
            ]),
          );

        expect(
          response.status,
        ).toBe(502);

        await expect(
          response.json(),
        ).resolves.toEqual({
          detail: {
            code: "UPSTREAM_UNAVAILABLE",
            message: "The service is temporarily unavailable. Please try again.",
          },
        });

        expect(
          consoleError,
        ).toHaveBeenCalled();
      },
    );


    it(
      "exports every HTTP method required by the frontend",
      () => {
        expect(
          typeof GET,
        ).toBe(
          "function",
        );

        expect(
          typeof POST,
        ).toBe(
          "function",
        );

        expect(
          typeof PUT,
        ).toBe(
          "function",
        );

        expect(
          typeof PATCH,
        ).toBe(
          "function",
        );

        expect(
          typeof DELETE,
        ).toBe(
          "function",
        );
      },
    );
  },
);


describe("authentication proxy resilience", () => {
  function authRequest(endpoint: string, signal?: AbortSignal) {
    return new Request(`http://frontend.test/api/v1/${endpoint}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "test-only-secret" }),
      signal,
    });
  }

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => { vi.useRealTimers(); });

  it.each(["auth/login", "auth/mfa/verify"])("bounds stalled headers for %s", async (endpoint) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() => new Promise(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    const pending = POST(authRequest(endpoint), makeContext(endpoint.split("/")));
    await vi.advanceTimersByTimeAsync(75_000);
    const response = await pending;
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ detail: { code: "UPSTREAM_TIMEOUT" } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds stalled body consumption after headers arrive", async () => {
    vi.useFakeTimers();
    const upstream = new Response("{}", { status: 200 });
    const bodyRead = vi.spyOn(upstream, "arrayBuffer").mockImplementation(() => new Promise(() => undefined));
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(upstream);
    vi.stubGlobal("fetch", fetchMock);
    const pending = POST(authRequest("auth/login"), makeContext(["auth", "login"]));
    await vi.advanceTimersByTimeAsync(0);
    expect(bodyRead).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(75_000);
    expect((await pending).status).toBe(504);
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it("cancels the upstream request when the caller disconnects", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() => new Promise(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    const pending = POST(authRequest("auth/login", controller.signal), makeContext(["auth", "login"]));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    controller.abort();
    expect((await pending).status).toBe(499);
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it("preserves decoded JSON and upstream authentication status without stale encoding metadata", async () => {
    const upstream = new Response(JSON.stringify({ code: "INVALID_CREDENTIALS" }), {
      status: 401,
      headers: { "content-type": "application/json", "content-encoding": "gzip", "content-length": "99" },
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(upstream);
    vi.stubGlobal("fetch", fetchMock);
    const response = await POST(authRequest("auth/login"), makeContext(["auth", "login"]));
    expect(response.status).toBe(401);
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(response.headers.get("content-length")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ code: "INVALID_CREDENTIALS" });
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("accept-encoding")).toBe("identity");
  });

  it("returns a sanitized 502 without logging upstream exception details", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new Error("test-only-secret")));
    const response = await POST(authRequest("auth/login"), makeContext(["auth", "login"]));
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("test-only-secret");
    expect(console.error).toHaveBeenCalledWith("Backend proxy request failed", {
      method: "POST", endpoint: "auth/login", reason: "upstream", durationMs: expect.any(Number),
    });
  });

  it("leaves non-auth requests streaming without an authentication deadline", async () => {
    vi.useFakeTimers();
    const upstream = new Response("export data");
    const bodyRead = vi.spyOn(upstream, "arrayBuffer");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(upstream);
    vi.stubGlobal("fetch", fetchMock);
    const response = await GET(new Request("http://frontend.test/api/v1/exams"), makeContext(["exams"]));
    expect(await response.text()).toBe("export data");
    expect(bodyRead).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
});
