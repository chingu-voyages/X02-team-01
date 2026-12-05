
import http from "k6/http";
import exec from "k6/execution";
import { check, sleep } from "k6";

import { getBaseUrl } from "../lib/safety.js";
import { authHeaders, loginLearner } from "../lib/auth.js";

const BASE_URL = getBaseUrl();

const VUS = Number(__ENV.TEST_VUS || "1");

if (![1, 5, 10].includes(VUS)) {
  throw new Error("Supported virtual user counts: 1, 5, 10.");
}

const fixtureName = __ENV.FIXTURE_FILE || "";

if (!/^learners-\d+-\d{8}T\d{6}Z\.json$/.test(fixtureName)) {
  throw new Error("A valid learner fixture filename is required.");
}

const fixture = JSON.parse(
  open(`../credentials/${fixtureName}`)
);

if (
  fixture.database !== "jhep249_perf" ||
  fixture.learners.length < VUS ||
  fixture.exams.length === 0
) {
  throw new Error("Invalid or insufficient learner fixtures.");
}

export const options = {
  vus: VUS,
  duration: "20s",
  setupTimeout: "2m",

  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{name:learner_login}": [
      "p(95)<1500",
    ],
    "http_req_duration{name:learner_catalog}": [
      "p(95)<500",
      "p(99)<1500",
    ],
    checks: ["rate==1"],
    iterations: ["count>0"],
  },
};

export function setup() {
  const tokens = [];

  // Authenticate sequentially to respect IP throttling.
  for (let index = 0; index < VUS; index++) {
    tokens.push(
      loginLearner(BASE_URL, fixture.learners[index])
    );
  }

  return { tokens };
}

export default function (data) {
  const token = data.tokens[exec.vu.idInTest - 1];

  if (!token) {
    exec.test.abort("No unique token assigned to virtual user.");
  }

  const response = http.get(
    `${BASE_URL}/api/v1/exams/catalog`,
    {
      headers: authHeaders(token),
      redirects: 0,
      timeout: "10s",
      tags: { name: "learner_catalog" },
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

  check(response, {
    "catalog returns HTTP 200": (r) => r.status === 200,

    "catalog contains published fixture exams": () =>
      Array.isArray(body?.exams) &&
      fixture.exams.every((expected) =>
        body.exams.some(
          (exam) =>
            exam.id === expected.id &&
            exam.question_count === fixture.exam_size &&
            exam.certification_id === fixture.certification_id &&
            exam.category_id === fixture.category_id
        )
      ),
  });

  sleep(1 + Math.random());
}
