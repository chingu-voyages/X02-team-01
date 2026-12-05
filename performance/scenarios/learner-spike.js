
import http from "k6/http";
import exec from "k6/execution";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

import { getBaseUrl } from "../lib/safety.js";
import { authHeaders, loginLearner } from "../lib/auth.js";

const BASE_URL = getBaseUrl();
const VUS = Number(__ENV.TEST_VUS || "500");

if (![200, 500].includes(VUS)) {
  throw new Error("Supported spike sizes: 200, 500.");
}

const fixtureName = __ENV.FIXTURE_FILE || "";

if (!/^learners-\d+-\d{8}T\d{6}Z\.json$/.test(fixtureName)) {
  throw new Error("A valid learner fixture filename is required.");
}

const learners = new SharedArray("spike learners", () =>
  JSON.parse(open(`../credentials/${fixtureName}`)).learners
);

const fixture = new SharedArray("spike exam metadata", () => {
  const data = JSON.parse(
    open(`../credentials/${fixtureName}`)
  );

  delete data.learners;

  return [data];
})[0];

if (
  fixture.database !== "jhep249_perf" ||
  learners.length < VUS ||
  fixture.exams.length === 0
) {
  throw new Error("Invalid or insufficient learner fixtures.");
}

export const options = {
  setupTimeout: "5m",

  scenarios: {
    learner_spike: {
      executor: "ramping-vus",
      startVUs: 0,

      stages: [
        { duration: "5s", target: 50 },
        { duration: "20s", target: 50 },
        { duration: "2s", target: VUS },
        { duration: "30s", target: VUS },
        { duration: "3s", target: 50 },
        { duration: "30s", target: 50 },
        { duration: "5s", target: 0 },
      ],

      gracefulRampDown: "15s",
      gracefulStop: "15s",
    },
  },

  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate<0.01"],
    iterations: ["count>0"],

    "http_req_duration{name:learner_login}": [
      "p(95)<1500",
    ],

    "http_req_duration{name:learner_catalog}": [
      "p(95)<500",
      "p(99)<1500",
    ],

    "http_reqs{phase:baseline}": ["count>0"],
    "http_reqs{phase:spike}": ["count>0"],
    "http_reqs{phase:recovery}": ["count>0"],

    "http_req_failed{phase:baseline}": ["rate==0"],
    "http_req_failed{phase:spike}": ["rate<0.01"],
    "http_req_failed{phase:recovery}": ["rate==0"],

    "http_req_duration{phase:baseline}": [
      "p(95)<500",
      "p(99)<1500",
    ],

    "http_req_duration{phase:spike}": [
      "p(95)<500",
      "p(99)<1500",
    ],

    "http_req_duration{phase:recovery}": [
      "p(95)<500",
      "p(99)<1500",
    ],
  },
};

export function setup() {
  const tokens = [];

  // Authenticate sequentially before the traffic spike.
  for (let index = 0; index < VUS; index++) {
    tokens.push(
      loginLearner(BASE_URL, learners[index])
    );
  }

  if (new Set(tokens).size !== VUS) {
    throw new Error("Learner sessions are not unique.");
  }

  return { tokens };
}

function currentPhase() {
  const elapsed =
    (Date.now() - exec.scenario.startTime) / 1000;

  if (elapsed >= 5 && elapsed < 25) {
    return "baseline";
  }

  if (elapsed >= 27 && elapsed < 57) {
    return "spike";
  }

  // Allow ten seconds for ramp-down and backlog drainage.
  if (elapsed >= 70 && elapsed < 90) {
    return "recovery";
  }

  return "transition";
}

export default function (data) {
  const token = data.tokens[exec.vu.idInTest - 1];

  if (!token) {
    exec.test.abort("Missing unique learner token.");
  }

  const phase = currentPhase();

  const response = http.get(
    `${BASE_URL}/api/v1/exams/catalog`,
    {
      headers: authHeaders(token),
      redirects: 0,
      timeout: "10s",

      tags: {
        name: "learner_catalog",
        phase,
      },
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
    "catalog returns HTTP 200": (r) =>
      r.status === 200,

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
