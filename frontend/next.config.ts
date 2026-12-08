import type { NextConfig } from "next";

// Story 2 (security hardening, JHEP-230): standard security response
// headers on every page and error response (AC1/AC2).
//
// CSP notes (documented exceptions, per the story's AC1):
// - script-src 'unsafe-inline': the App Router bootstrap runtime emits
//   inline scripts; the nonce-based CSP variant is the follow-up
//   hardening step and requires per-request middleware.
// - img-src https:: question images are served from the Cloudflare R2
//   public bucket whose host is MEDIA_BASE_URL — a runtime-only value
//   that Render does not pass into Docker builds, so the host cannot be
//   pinned into a build-time CSP. The scheme source covers any HTTPS
//   image origin without a host wildcard.
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      process.env.NODE_ENV === "development"
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Browsers ignore HSTS over plain HTTP, so emitting it unconditionally
  // is safe for local development and required on HTTPS deployments.
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

// Browser login/registration requests use the same-origin
// `/api/v1/...` path. The same-origin proxy lives in
// src/app/api/v1/[...path]/route.ts, which reads BACKEND_PROXY_TARGET
// per request (defaults to the local FastAPI port).
//
// Why not next.config rewrites: their destinations are baked into the
// build's routes manifest. A deployment whose build environment lacks
// BACKEND_PROXY_TARGET (e.g. Render's docker runtime does not pass env
// vars into builds) permanently proxies to the localhost fallback —
// the runtime env var is never consulted. The route handler reads the
// env at request time, so the target is genuinely runtime-configurable.

const nextConfig: NextConfig = {
  output: "standalone",

  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },

  cacheComponents: true,
  partialPrefetching: true,

  turbopack: {
    rules: {
      "*.css": {
        loaders: [
          "@tailwindcss/turbopack",
        ],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;