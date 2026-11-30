/** Learner-owned submitted attempt summaries, not live exam data. */
export type HistoryResult =
  | { result_status: "finalized"; score_percent: number; passed: boolean }
  | {
      result_status: "pending_manual_grading" | "not_assessed" | "unavailable";
      score_percent: null;
      passed: null;
    };

export type ExamHistoryAttempt = {
  attempt_id: string;
  practice_exam_id: string | null;
  certification_name: string;
  name: string | null;
  submitted_at: string | null;
} & HistoryResult;

export type ExamHistory = { attempts: ExamHistoryAttempt[] };
