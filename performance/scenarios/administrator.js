
import exec from "k6/execution";
import { sleep } from "k6";
import { Counter } from "k6/metrics";

import { getBaseUrl } from "../lib/safety.js";
import { requestJson, requireCheck } from "../lib/http.js";

const API = `${getBaseUrl()}/api/v1`;

const VUS = Number(__ENV.TEST_VUS || "1");

const SOAK_DURATION = __ENV.SOAK_DURATION || "";

if (
  SOAK_DURATION &&
  !["2m", "20m"].includes(SOAK_DURATION)
) {
  throw new Error("Supported soak durations: 2m, 20m.");
}

const ROUNDS = 4;

if (![1, 5].includes(VUS)) {
  throw new Error("Supported administrator counts: 1, 5.");
}

const sessionFile = __ENV.SESSION_FILE || "";

if (!/^admin-session-[a-zA-Z0-9]+\.local\.json$/.test(sessionFile)) {
  throw new Error("Invalid administrator session filename.");
}

const sessions = JSON.parse(
  open(`../credentials/${sessionFile}`)
);

if (
  sessions.database !== "jhep249_perf" ||
  sessions.tokens.length !== VUS ||
  new Set(sessions.tokens).size !== VUS
) {
  throw new Error("Invalid administrator sessions.");
}

const completedRounds = new Counter("completed_admin_rounds");
const validatedReads = new Counter("validated_admin_reads");

const endpoints = [
  {
    name: "admin_dashboard",
    path: "/admin/dashboard/overview?period=30",
    validate: (body) =>
      Number.isInteger(body.registered_learners) &&
      body.registered_learners >= 10 &&
      Number.isInteger(body.completed_attempts) &&
      body.completed_attempts >= 16,
  },
  {
    name: "admin_manage_exams",
    path: "/admin/practice-exams",
    validate: (body) =>
      Array.isArray(body.items) &&
      body.count === body.items.length &&
      body.items.filter(
        (exam) => exam.status === "published"
      ).length >= 2,
  },
  {
    name: "admin_question_bank",
    path: "/admin/questions?page=1&page_size=25",
    validate: (body) =>
      Array.isArray(body.items) &&
      body.items.length === 25 &&
      body.count >= 50,
  },
  {
    name: "admin_users",
    path: "/admin/users?limit=50&offset=0",
    validate: (body) =>
      Array.isArray(body.items) &&
      body.items.length > 0 &&
      body.total >= 16,
  },
  {
    name: "admin_grading_queue",
    path: "/admin/grading/pending",
    validate: (body) =>
      Array.isArray(body.items) &&
      body.count === body.items.length,
  },
  {
    name: "admin_exam_performance",
    path: "/admin/dashboard/exam-performance?period=30",
    validate: (body) =>
      Number.isInteger(body.graded_attempts) &&
      body.graded_attempts >= 16 &&
      Array.isArray(body.by_exam) &&
      body.by_exam.length >= 2,
  },
  {
    name: "admin_question_performance",
    path: "/admin/dashboard/question-rates?period=30",
    validate: (body) =>
      Array.isArray(body.items) &&
      body.count === body.items.length &&
      body.items.length > 0,
  },
];

export const options = {
  scenarios: {
    administrator: {
      vus: VUS,
      ...(SOAK_DURATION
        ? {
            executor: "constant-vus",
            duration: SOAK_DURATION,
            gracefulStop: "1m",
          }
        : {
            executor: "per-vu-iterations",
            iterations: ROUNDS,
            maxDuration: "3m",
          }),
    },
  },

  thresholds: {
    http_req_failed: ["rate<0.01"],
    checks: ["rate==1"],

    iterations: [
      SOAK_DURATION
        ? "count>0"
        : `count==${VUS * ROUNDS}`,
    ],

    completed_admin_rounds: [
      SOAK_DURATION
        ? `count>=${VUS}`
        : `count==${VUS * ROUNDS}`,
    ],

    validated_admin_reads: [
      SOAK_DURATION
        ? `count>=${VUS * endpoints.length}`
        : `count==${VUS * ROUNDS * endpoints.length}`,
    ],

    "http_req_duration{name:admin_dashboard}": [
      "p(95)<1000",
    ],
    "http_req_duration{name:admin_manage_exams}": [
      "p(95)<500",
    ],
    "http_req_duration{name:admin_question_bank}": [
      "p(95)<500",
    ],
    "http_req_duration{name:admin_users}": [
      "p(95)<500",
    ],
    "http_req_duration{name:admin_grading_queue}": [
      "p(95)<1000",
    ],
    "http_req_duration{name:admin_exam_performance}": [
      "p(95)<1000",
    ],
    "http_req_duration{name:admin_question_performance}": [
      "p(95)<1000",
    ],
  },
};

export default function () {
  const token = sessions.tokens[exec.vu.idInTest - 1];

  if (!token) {
    exec.test.abort("Missing unique administrator session.");
  }

  for (const endpoint of endpoints) {
    const response = requestJson({
      url: `${API}${endpoint.path}`,
      token,
      name: endpoint.name,
    });

    requireCheck(response, {
      [`${endpoint.name}: response data is valid`]:
        endpoint.validate,
    });

    validatedReads.add(1);

    sleep(0.5 + Math.random());
  }

  completedRounds.add(1);

  if (SOAK_DURATION) {
    sleep(5 + Math.random() * 5);
  }
}
