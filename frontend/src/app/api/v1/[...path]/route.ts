const localBackend = "http://127.0.0.1:8010";
// Leave time for a cold backend to wake, with headroom before the 90s UI deadline.
const authProxyTimeoutMs = 75_000;

function backendProxyTarget() {
  const configured = process.env.BACKEND_PROXY_TARGET?.trim();
  return (configured || localBackend).replace(/\/+$/, "").replace(/\/api\/v1$/, "");
}

const hopByHopHeaders = new Set([
  "host", "connection", "keep-alive", "transfer-encoding", "upgrade", "content-length",
]);

function authEndpoint(method: string, path: string[]): string | null {
  if (method !== "POST") return null;
  const endpoint = path.join("/");
  return endpoint === "auth/login" || endpoint === "auth/mfa/verify" ? endpoint : null;
}

function proxyFailure(status: number, code: string, message: string): Response {
  return Response.json({ detail: { code, message } }, {
    status, headers: { "cache-control": "no-store" },
  });
}

async function proxy(
  request: Request,
  ctx: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await ctx.params;
  const search = new URL(request.url).search;
  const target = backendProxyTarget();
  const url = `${target}/api/v1/${path.map(encodeURIComponent).join("/")}${search}`;
  const endpoint = authEndpoint(request.method, path);
  const headers = new Headers(request.headers);
  for (const header of hopByHopHeaders) headers.delete(header);

  // Fetch decodes compressed upstream bodies. Prefer identity for auth and
  // remove stale encoding metadata when forwarding those decoded bytes.
  if (endpoint) headers.set("accept-encoding", "identity");

  const startedAt = Date.now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const state: { failure: "timeout" | "cancelled" | "upstream" } = { failure: "upstream" };
  let rejectDeadline: (reason: Error) => void = () => undefined;
  const deadline = new Promise<never>((_, reject) => { rejectDeadline = reject; });
  const stop = (reason: "timeout" | "cancelled") => {
    state.failure = reason;
    rejectDeadline(new Error(reason));
    controller.abort();
  };
  const cancel = () => stop("cancelled");

  const forward = async (): Promise<Response> => {
    const body = request.method !== "GET" && request.method !== "HEAD"
      ? await request.arrayBuffer() : undefined;
    if (endpoint && controller.signal.aborted) throw new Error("cancelled");
    const upstream = await fetch(url, {
      method: request.method, headers, body, redirect: "manual", cache: "no-store",
      ...(endpoint ? { signal: controller.signal } : {}),
    });
    const responseHeaders = new Headers(upstream.headers);
    for (const header of hopByHopHeaders) responseHeaders.delete(header);
    // Keep non-auth traffic streaming; uploads/exports do not share this deadline.
    if (!endpoint) return new Response(upstream.body, {
      status: upstream.status, headers: responseHeaders,
    });

    // Bound auth body consumption as well as response headers. Node fetch
    // already decodes supported encodings, but retains the original headers.
    const encoding = responseHeaders.get("content-encoding");
    if (encoding && !encoding.split(",").every((value) =>
      ["identity", "gzip", "x-gzip", "deflate", "x-deflate", "br"].includes(value.trim().toLowerCase()),
    )) {
      throw new Error("Unsupported upstream authentication encoding");
    }
    const responseBody = upstream.body === null ? null : await upstream.arrayBuffer();
    responseHeaders.delete("content-encoding");
    responseHeaders.set("cache-control", "no-store");
    return new Response(responseBody, { status: upstream.status, headers: responseHeaders });
  };

  try {
    if (!endpoint) return await forward();
    timer = setTimeout(() => stop("timeout"), authProxyTimeoutMs);
    request.signal.addEventListener("abort", cancel, { once: true });
    if (request.signal.aborted) cancel();
    return await Promise.race([deadline, forward()]);
  } catch {
    if (endpoint) controller.abort();
    // Never log passwords, headers, tokens, URLs, query strings or raw errors.
    console.error("Backend proxy request failed", {
      method: request.method,
      endpoint: endpoint ?? "other",
      reason: state.failure,
      durationMs: Date.now() - startedAt,
    });
    if (state.failure === "timeout") {
      return proxyFailure(504, "UPSTREAM_TIMEOUT", "The server took too long to respond. Please try again.");
    }
    if (state.failure === "cancelled") {
      return proxyFailure(499, "REQUEST_CANCELLED", "The request was cancelled.");
    }
    return proxyFailure(502, "UPSTREAM_UNAVAILABLE", "The service is temporarily unavailable. Please try again.");
  } finally {
    clearTimeout(timer);
    if (endpoint) request.signal.removeEventListener("abort", cancel);
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
export const HEAD = proxy;
export const OPTIONS = proxy;
