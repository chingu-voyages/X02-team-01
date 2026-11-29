import type { ExamHistory, ExamHistoryAttempt } from "@/types/exam-history.types";

export const firstId = "11111111-1111-4111-8111-111111111111";
export const secondId = "22222222-2222-4222-8222-222222222222";
export const pendingId = "33333333-3333-4333-8333-333333333333";
export const legacyId = "44444444-4444-4444-8444-444444444444";
export const unavailableId = "55555555-5555-4555-8555-555555555555";
export const practiceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

export const newest: ExamHistoryAttempt = {
  attempt_id: secondId,
  practice_exam_id: practiceId,
  certification_name: "Computer Science",
  name: "Algorithms and data structures",
  submitted_at: "2026-11-28T14:00:00.123456Z",
  result_status: "finalized",
  score_percent: 85.5,
  passed: true,
};
export const earlier: ExamHistoryAttempt = {
  ...newest,
  attempt_id: firstId,
  submitted_at: "2026-11-25T14:00:00Z",
  score_percent: 55,
  passed: false,
};
export const pending: ExamHistoryAttempt = {
  ...newest,
  attempt_id: pendingId,
  practice_exam_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  name: "Written exam",
  submitted_at: "2026-11-27T14:00:00Z",
  result_status: "pending_manual_grading",
  score_percent: null,
  passed: null,
};
export const legacy: ExamHistoryAttempt = {
  ...newest,
  attempt_id: legacyId,
  practice_exam_id: null,
  name: null,
  submitted_at: "2026-11-24T14:00:00Z",
  result_status: "not_assessed",
  score_percent: null,
  passed: null,
};
export const unavailable: ExamHistoryAttempt = {
  ...legacy,
  attempt_id: unavailableId,
  submitted_at: null,
  result_status: "unavailable",
};
export const history: ExamHistory = { attempts: [newest, pending, earlier, legacy, unavailable] };
