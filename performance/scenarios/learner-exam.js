
import exec from "k6/execution";
import { sleep } from "k6";
import { Counter } from "k6/metrics";
import { SharedArray } from "k6/data";

import { getBaseUrl } from "../lib/safety.js";
import { loginLearner } from "../lib/auth.js";
import { requestJson, requireCheck } from "../lib/http.js";

const BASE_URL = getBaseUrl();
const API = `${BASE_URL}/api/v1`;

const VUS = Number(__ENV.TEST_VUS || "1");

const SOAK_DURATION = __ENV.SOAK_DURATION || "";

if (
  SOAK_DURATION &&
  !["2m", "20m"].includes(SOAK_DURATION)
) {
  throw new Error("Supported soak durations: 2m, 20m.");
}


if (![1, 5, 10, 50, 100, 200, 500, 1000].includes(VUS)) {
  throw new Error("Supported virtual user counts: 1, 5, 10, 50, 100, 200, 500, 1000.");
}

const fixtureName = __ENV.FIXTURE_FILE || "";

if (!/^learners-\d+-\d{8}T\d{6}Z\.json$/.test(fixtureName)) {
  throw new Error("A valid learner fixture filename is required.");
}

const learners = new SharedArray("performance learners", () =>
  JSON.parse(open(`../credentials/${fixtureName}`)).learners
);

const fixture = new SharedArray("performance exam metadata", () => {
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

const completedExams = new Counter("completed_exams");
const savedAnswers = new Counter("saved_answers");
const submittedAnswers = new Counter("submitted_answers");

export const options = {
  setupTimeout: "5m",

  scenarios: {
    learner_exam: {
      vus: VUS,
      ...(SOAK_DURATION
        ? {
            executor: "constant-vus",
            duration: SOAK_DURATION,
            gracefulStop: "2m",
          }
        : {
            executor: "per-vu-iterations",
            iterations: 1,
            maxDuration: "10m",
          }),
    },
  },

  thresholds: {
    http_req_failed: ["rate<0.01"],
    checks: ["rate==1"],

    iterations: [
      SOAK_DURATION ? "count>0" : `count==${VUS}`,
    ],
    completed_exams: [
      SOAK_DURATION ? `count>=${VUS}` : `count==${VUS}`,
    ],
    saved_answers: [
      SOAK_DURATION
        ? `count>=${VUS * fixture.exam_size}`
        : `count==${VUS * fixture.exam_size}`,
    ],
    submitted_answers: [
      SOAK_DURATION
        ? `count>=${VUS * fixture.exam_size}`
        : `count==${VUS * fixture.exam_size}`,
    ],

    "http_req_duration{name:learner_login}": [
      "p(95)<1500",
    ],
    "http_req_duration{name:exam_create}": [
      "p(95)<2000",
    ],
    "http_req_duration{name:exam_resume}": [
      "p(95)<500",
    ],
    "http_req_duration{name:answer_autosave}": [
      "p(95)<500",
    ],
    "http_req_duration{name:answer_submit}": [
      "p(95)<1000",
    ],
    "http_req_duration{name:exam_submit}": [
      "p(95)<2000",
    ],
    "http_req_duration{name:exam_results}": [
      "p(95)<1000",
    ],
  },
};

export function setup() {
  const tokens = [];

  for (let index = 0; index < VUS; index++) {
    tokens.push(
      loginLearner(BASE_URL, learners[index])
    );
  }

  return { tokens };
}

function selectCorrectOption(question) {
  // Our synthetic questions are simple addition problems.
  // Determine the answer independently of the grading API.
  const match = question.question_text.match(
    /What is (\d+) \+ 1\?/
  );

  requireCheck(question, {
    "synthetic question is valid": (q) =>
      q.question_type === "multiple_choice" &&
      match !== null &&
      Array.isArray(q.options),
  });

  const expected = String(Number(match[1]) + 1);

  const option = question.options.find(
    (item) => item.option_text === expected
  );

  requireCheck(option, {
    "correct synthetic option exists": (o) =>
      Boolean(o?.id),
  });

  return option.id;
}

export default function (data) {
  const index = exec.vu.idInTest - 1;
  const token = data.tokens[index];

  if (!token) {
    exec.test.abort("Missing unique learner token.");
  }

  const exam = fixture.exams[index % fixture.exams.length];

  const catalog = requestJson({
    url: `${API}/exams/catalog`,
    token,
    name: "learner_catalog",
  });

  requireCheck(catalog, {
    "assigned exam is published": (body) =>
      Array.isArray(body.exams) &&
      body.exams.some((item) => item.id === exam.id),
  });

  sleep(0.5 + Math.random());

  const created = requestJson({
    method: "POST",
    url: `${API}/exams`,
    token,
    name: "exam_create",
    expectedStatus: 201,
    payload: {
      practice_exam_id: exam.id,
      certification_id: fixture.certification_id,
      category_id: fixture.category_id,
      question_count: fixture.exam_size,
    },
  });

  requireCheck(created, {
    "exam created successfully": (body) =>
      typeof body.attempt_id === "string" &&
      body.status === "in_progress" &&
      body.question_count === fixture.exam_size &&
      Array.isArray(body.questions) &&
      body.questions.length === fixture.exam_size,

    "assigned questions are unique": (body) =>
      Array.isArray(body.questions) &&
      new Set(body.questions.map((q) => q.id)).size ===
        fixture.exam_size,
  });

  const attemptId = created.attempt_id;
  const attemptUrl = `${API}/exams/${attemptId}`;

  const resumed = requestJson({
    url: attemptUrl,
    token,
    name: "exam_resume",
  });

  requireCheck(resumed, {
    "attempt restored correctly": (body) =>
      body.attempt_id === attemptId &&
      body.status === "in_progress" &&
      Number.isInteger(body.recovery_revision) &&
      Array.isArray(body.questions) &&
      body.questions.map((q) => q.id).join(",") ===
        created.questions.map((q) => q.id).join(","),
  });

  let revision = resumed.recovery_revision;
  const expectedAnswers = {};

  for (const question of resumed.questions) {
    const optionId = selectCorrectOption(question);

    expectedAnswers[question.id] = optionId;

    sleep(0.5 + Math.random());

    const responseUrl =
      `${attemptUrl}/responses/${question.id}`;

    const saved = requestJson({
      method: "PUT",
      url: responseUrl,
      token,
      name: "answer_autosave",
      payload: {
        selected_option_ids: [optionId],
        text_response: null,
        expected_revision: revision,
      },
    });

    requireCheck(saved, {
      "answer saved without loss": (body) =>
        body.attempt_id === attemptId &&
        body.question_version_id === question.id &&
        body.is_submitted === false &&
        body.selected_option_ids?.length === 1 &&
        body.selected_option_ids[0] === optionId,

      "autosave revision advanced": (body) =>
        Number.isInteger(body.recovery_revision) &&
        body.recovery_revision > revision,
    });

    revision = saved.recovery_revision;
    savedAnswers.add(1);

    const submitted = requestJson({
      method: "POST",
      url: `${responseUrl}/submit`,
      token,
      name: "answer_submit",
      payload: {
        selected_option_ids: [optionId],
        text_response: null,
        expected_revision: revision,
      },
    });

    requireCheck(submitted, {
      "question submitted and graded correctly": (body) =>
        body.attempt_id === attemptId &&
        body.question_version_id === question.id &&
        body.is_submitted === true &&
        body.feedback_released === true &&
        body.is_correct === true,

      "submission revision advanced": (body) =>
        Number.isInteger(body.recovery_revision) &&
        body.recovery_revision > revision,
    });

    revision = submitted.recovery_revision;
    submittedAnswers.add(1);
  }

  const restored = requestJson({
    url: attemptUrl,
    token,
    name: "exam_resume",
  });

  requireCheck(restored, {
    "all submitted answers persisted": (body) =>
      Array.isArray(body.questions) &&
      body.questions.length === fixture.exam_size &&
      body.questions.every(
        (q) =>
          q.response?.is_submitted === true &&
          q.response?.selected_option_ids?.length === 1 &&
          q.response.selected_option_ids[0] ===
            expectedAnswers[q.id]
      ),

    "recovery revision is consistent": (body) =>
      body.recovery_revision === revision,
  });

  const finalized = requestJson({
    method: "POST",
    url: `${attemptUrl}/submit`,
    token,
    name: "exam_submit",
    payload: {
      expected_revision: revision,
    },
  });

  requireCheck(finalized, {
    "exam finalized successfully": (body) =>
      body.attempt_id === attemptId &&
      body.status === "submitted" &&
      body.answered_count === fixture.exam_size &&
      body.unanswered_count === 0,
  });

  const results = requestJson({
    url: `${attemptUrl}/results`,
    token,
    name: "exam_results",
  });

  requireCheck(results, {
    "all questions graded": (body) =>
      body.attempt_id === attemptId &&
      body.status === "submitted" &&
      body.grading_complete === true &&
      body.graded_count === fixture.exam_size &&
      body.correct_count === fixture.exam_size &&
      body.incorrect_count === 0 &&
      body.pending_manual_grading_count === 0,

    "exam score is correct": (body) =>
      body.score_percent === 100 &&
      body.passed === true,
  });

  completedExams.add(1);

  if (SOAK_DURATION) {
    sleep(15 + Math.random() * 10);
  }
}
