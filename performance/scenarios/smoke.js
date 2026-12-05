
import http from "k6/http";
import { check, sleep } from "k6";

import { getBaseUrl } from "../lib/safety.js";
import { smokeThresholds } from "../config/thresholds.js";

const BASE_URL = getBaseUrl();

export const options = {
  vus: 1,
  duration: "15s",
  thresholds: smokeThresholds,
};

export default function () {
  const response = http.get(`${BASE_URL}/health`, {
    timeout: "5s",
    redirects: 0,
    tags: {
      name: "health",
    },
  });

  check(response, {
    "health returns HTTP 200": (r) => r.status === 200,

    "health reports ok": (r) => {
      try {
        return r.json("status") === "ok";
      } catch {
        return false;
      }
    },
  });

  sleep(1);
}
