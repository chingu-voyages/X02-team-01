
import http from "k6/http";
import exec from "k6/execution";
import { sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

import { getBaseUrl } from "../lib/safety.js";
import { authHeaders, loginLearner } from "../lib/auth.js";
import { requestJson, requireCheck } from "../lib/http.js";

const BASE_URL = getBaseUrl();
const API = `${BASE_URL}/api/v1`;

const VUS = Number(__ENV.TEST_VUS || "1");

if (![1, 5, 10].includes(VUS)) {
  throw new Error("Supported virtual user counts: 1, 5, 10.");
}

const fixtureName = __ENV.FIXTURE_FILE || "";

if (!/^learners-\d+-\d{8}T\d{6}Z\.json$/.test(fixtureName)) {
  throw new Error("A valid learner fixture is required.");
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

const autosaveConflicts = new Counter("autosave_conflicts");
const submissionConflicts = new Counter("submission_conflicts");
const preservedAnswers = new Counter("preserved_answers");
const completedExams = new Counter("completed_exams");
const submissionSkew = new Trend("submission_start_skew", true);

export const options = {
  setupTimeout: "2m",

  batch: 20,
  batchPerHost: 20,

  scenarios: {
    learner_contention: {
      executor: "per-vu-iterations",
      vus: VUS,
      iterations: 1,
      maxDuration: "2m",
    },
  },

  thresholds: {
    http_req_failed: ["rate==0"],
    checks: ["rate==1"],

    iterations: [`count==${VUS}`],
    completed_exams: [`count==${VUS}`],
    autosave_conflicts: [`count==${VUS}`],
    submission_conflicts: [`count==${VUS}`],
    preserved_answers: [`count==${VUS}`],

    submission_start_skew: ["max<1000"],

    "http_req_duration{name:autosave_race}": [
      "p(95)<500",
    ],

    "http_req_duration{name:submission_race}": [
      "p(95)<2000",
    ],
  },
};

export function setup() {
  const tokens = [];

  for (let index = 0; index < VUS; index++) {
    tokens.push(
      loginLearner(BASE_URL, fixture.learners[index])
    );
  }

  return {
    tokens,
    submitAt: Date.now() + 15000,
  };
}

function correctOption(question) {
  const match = question.question_text.match(
    /What is (\d+) \+ 1\?/
  );

  requireCheck(question, {
    "valid synthetic question": (q) =>
      q.question_type === "multiple_choice" &&
      match !== null &&
      Array.isArray(q.options),
  });

  const expected = String(Number(match[1]) + 1);

  const option = question.options.find(
    (item) => item.option_text === expected
  );

  requireCheck(option, {
    "correct option exists": (o) => Boolean(o?.id),
  });

  return option.id;
}

function raceRequests({
  method,
  url,
  token,
  payloads,
  name,
}) {
  const responses = http.batch(
    payloads.map((payload) => ({
      method,
      url,
      body: JSON.stringify(payload),
      params: {
        headers: authHeaders(token),
        redirects: 0,
        timeout: "15s",

        // A controlled conflict is expected only here.
        responseCallback: http.expectedStatuses(200, 409),

        tags: { name },
      },
    }))
  );

  const accepted = responses.filter(
    (response) => response.status === 200
  );

  const rejected = responses.filter(
    (response) => response.status === 409
  );

  requireCheck(responses, {
    [`${name}: exactly one accepted write`]: () =>
      accepted.length === 1,

    [`${name}: exactly one rejected write`]: () =>
      rejected.length === 1,
  });

  const conflict = rejected[0].json();

  requireCheck(conflict, {
    [`${name}: stale revision rejected`]: (body) =>
      body.detail?.code === "RECOVERY_REVISION_CONFLICT",
  });

  return accepted[0].json();
}

export default function (data) {
  const index = exec.vu.idInTest - 1;
  const token = data.tokens[index];

  if (!token) {
    exec.test.abort("Missing unique learner token.");
  }

  const exam = fixture.exams[
    index % fixture.exams.length
  ];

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
    "exam created": (body) =>
      body.status === "in_progress" &&
      typeof body.attempt_id === "string" &&
      body.questions?.length === fixture.exam_size,
  });

  const attemptId = created.attempt_id;
  const attemptUrl = `${API}/exams/${attemptId}`;

  const resumed = requestJson({
    url: attemptUrl,
    token,
    name: "exam_resume",
  });

  requireCheck(resumed, {
    "initial recovery revision is valid": (body) =>
      Number.isInteger(body.recovery_revision) &&
      body.attempt_id === attemptId &&
      body.questions?.length === fixture.exam_size,
  });

  let revision = resumed.recovery_revision;

  // Test 1: Two different autosaves using the same revision.
  const firstQuestion = resumed.questions[0];

  requireCheck(firstQuestion, {
    "question has competing answer options": (q) =>
      q.options?.length >= 2 &&
      q.options[0].id !== q.options[1].id,
  });

  const optionA = firstQuestion.options[0].id;
  const optionB = firstQuestion.options[1].id;

  const autosave = raceRequests({
    method: "PUT",
    url: `${attemptUrl}/responses/${firstQuestion.id}`,
    token,
    name: "autosave_race",
    payloads: [optionA, optionB].map((optionId) => ({
      selected_option_ids: [optionId],
      text_response: null,
      expected_revision: revision,
    })),
  });

  requireCheck(autosave, {
    "winning autosave advanced revision exactly once": (body) =>
      body.recovery_revision === revision + 1,

    "winning autosave contains one valid answer": (body) =>
      body.attempt_id === attemptId &&
      body.question_version_id === firstQuestion.id &&
      body.is_submitted === false &&
      body.selected_option_ids?.length === 1 &&
      [optionA, optionB].includes(
        body.selected_option_ids[0]
      ),
  });

  autosaveConflicts.add(1);

  revision = autosave.recovery_revision;

  const winningOption = autosave.selected_option_ids[0];

  const restored = requestJson({
    url: attemptUrl,
    token,
    name: "exam_resume",
  });

  const restoredQuestion = restored.questions.find(
    (question) => question.id === firstQuestion.id
  );

  requireCheck(restoredQuestion, {
    "winning answer persisted without overwrite": (q) =>
      q?.response?.selected_option_ids?.length === 1 &&
      q.response.selected_option_ids[0] === winningOption &&
      q.response.is_submitted === false,

    "stale write did not advance revision": () =>
      restored.recovery_revision === revision,
  });

  preservedAnswers.add(1);

  // Finish all questions using known correct synthetic answers.
  for (const question of resumed.questions) {
    const optionId = correctOption(question);

    const submitted = requestJson({
      method: "POST",
      url: `${attemptUrl}/responses/${question.id}/submit`,
      token,
      name: "answer_submit",
      payload: {
        selected_option_ids: [optionId],
        text_response: null,
        expected_revision: revision,
      },
    });

    requireCheck(submitted, {
      "question correctly submitted": (body) =>
        body.attempt_id === attemptId &&
        body.question_version_id === question.id &&
        body.is_submitted === true &&
        body.is_correct === true,

      "answer revision advanced exactly once": (body) =>
        body.recovery_revision === revision + 1,
    });

    revision = submitted.recovery_revision;
  }

  // Test 2: Align all learners at a shared submission time.
  const remaining = data.submitAt - Date.now();

  if (remaining > 0) {
    sleep(remaining / 1000);
  }

  const skew = Math.abs(Date.now() - data.submitAt);

  submissionSkew.add(skew);

  requireCheck(skew, {
    "submission started within synchronization window": (value) =>
      value < 1000,
  });

  // Each learner sends two competing final submissions.
  const finalized = raceRequests({
    method: "POST",
    url: `${attemptUrl}/submit`,
    token,
    name: "submission_race",
    payloads: [
      { expected_revision: revision },
      { expected_revision: revision },
    ],
  });

  requireCheck(finalized, {
    "exam finalized exactly once": (body) =>
      body.attempt_id === attemptId &&
      body.status === "submitted" &&
      body.recovery_revision === revision + 1 &&
      body.answered_count === fixture.exam_size &&
      body.unanswered_count === 0,
  });

  submissionConflicts.add(1);

  const results = requestJson({
    url: `${attemptUrl}/results`,
    token,
    name: "exam_results",
  });

  requireCheck(results, {
    "final score is correct": (body) =>
      body.attempt_id === attemptId &&
      body.status === "submitted" &&
      body.grading_complete === true &&
      body.correct_count === fixture.exam_size &&
      body.graded_count === fixture.exam_size &&
      body.score_percent === 100 &&
      body.passed === true,
  });

  const finalState = requestJson({
    url: attemptUrl,
    token,
    name: "exam_resume",
  });

  requireCheck(finalState, {
    "duplicate submission did not mutate final state": (body) =>
      body.status === "submitted" &&
      body.recovery_revision === finalized.recovery_revision &&
      body.questions.length === fixture.exam_size &&
      body.questions.every(
        (q) => q.response?.is_submitted === true
      ),
  });

  completedExams.add(1);
}
