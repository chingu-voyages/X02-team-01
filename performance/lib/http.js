
import http from "k6/http";
import { check, fail } from "k6";

import { authHeaders } from "./auth.js";

export function requestJson({
  method = "GET",
  url,
  token,
  payload = null,
  name,
  expectedStatus = 200,
}) {
  const response = http.request(
    method,
    url,
    payload === null ? null : JSON.stringify(payload),
    {
      headers: authHeaders(token),
      redirects: 0,
      timeout: "15s",
      tags: { name },
    }
  );

  let body = null;

  if (response.status === expectedStatus) {
    try {
      body = response.json();
    } catch {
      body = null;
    }
  }

  requireCheck(response, {
    [`${name}: expected HTTP status`]: (r) =>
      r.status === expectedStatus,

    [`${name}: valid JSON response`]: () =>
      body !== null,
  });

  return body;
}

export function requireCheck(value, assertions) {
  if (!check(value, assertions)) {
    fail("Workflow validation failed.");
  }
}
