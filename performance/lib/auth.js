
import http from "k6/http";
import { check } from "k6";

export function authHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

export function loginLearner(baseUrl, learner) {
  const response = http.post(
    `${baseUrl}/api/v1/auth/login`,
    JSON.stringify({
      email: learner.email,
      password: learner.password,
    }),
    {
      headers: {
        "Content-Type": "application/json",
      },
      redirects: 0,
      timeout: "15s",
      tags: { name: "learner_login" },
    }
  );

  let body = null;

  if (response.status === 200) {
    try {
      body = response.json();
    } catch {
      body = null;
    }
  }

  const valid = check(response, {
    "login returns HTTP 200": (r) => r.status === 200,
    "login returns learner token": () =>
      typeof body?.access_token === "string" &&
      body.access_token.length > 0 &&
      body.learner?.role === "learner" &&
      body.learner?.id === learner.id &&
      !body.mfa_required &&
      !body.mfa_enrollment_required,
  });

  if (!valid) {
    throw new Error(`Learner login failed: HTTP ${response.status}`);
  }

  return body.access_token;
}
