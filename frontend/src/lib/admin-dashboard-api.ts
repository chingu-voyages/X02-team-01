import { apiRequest } from "@/lib/api-client";

export type DashboardPeriod = "7" | "30" | "90" | "all" | "custom";

export interface AttemptByExam {
  exam_id: string | null;
  title: string;
  count: number;
}

export interface DashboardOverview {
  registered_learners: number;
  completed_attempts: number;
  participating_learners: number;
  pending_question_reviews: number;
  review_breakdown: {
    submitted: number;
    in_review: number;
  };
  attempts_by_exam: AttemptByExam[];
  filters: Record<string, unknown>;
  generated_at: string;
}

export interface DashboardFilters {
  period: DashboardPeriod;
  from?: string;
  to?: string;
  exam_id?: string;
}

export async function getDashboardOverview(
  token: string,
  filters: DashboardFilters,
): Promise<DashboardOverview> {
  const params = new URLSearchParams();
  params.set("period", filters.period);

  if (filters.period === "custom") {
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
  }

  if (filters.exam_id) params.set("exam_id", filters.exam_id);

  return apiRequest<DashboardOverview>(
    `/admin/dashboard/overview?${params.toString()}`,
    token,
  );
}

export interface QuestionAnswerRateRow {
  question_id: string;
  question_version_id: string;
  version_number: number;
  question_preview: string;
  responses: number;
  correct: number;
  incorrect_or_unanswered: number;
  correct_rate: number | null;
  limited_sample: boolean;
}

export interface QuestionAnswerRateList {
  items: QuestionAnswerRateRow[];
  count: number;
}

export async function getQuestionAnswerRates(
  token: string,
  filters: DashboardFilters & { q?: string },
): Promise<QuestionAnswerRateList> {
  const params = new URLSearchParams();
  params.set("period", filters.period);

  if (filters.period === "custom") {
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
  }

  if (filters.exam_id) params.set("exam_id", filters.exam_id);
  if (filters.q) params.set("q", filters.q);

  return apiRequest<QuestionAnswerRateList>(
    `/admin/dashboard/question-rates?${params.toString()}`,
    token,
  );
}

export interface ExamPerformanceRow {
  exam_id: string | null;
  title: string;
  graded_attempts: number;
  pass_count: number;
  fail_count: number;
  pass_rate: number | null;
  fail_rate: number | null;
  average_score_pct: number | null;
  limited_sample: boolean;
}

export interface ExamPerformanceReport {
  graded_attempts: number;
  average_score_pct: number | null;
  pass_count: number;
  fail_count: number;
  pass_rate: number | null;
  fail_rate: number | null;
  pending_grading: number;
  by_exam: ExamPerformanceRow[];
  filters: Record<string, unknown>;
  generated_at: string;
}

export async function getExamPerformance(
  token: string,
  filters: DashboardFilters & { q?: string },
): Promise<ExamPerformanceReport> {
  const params = new URLSearchParams();
  params.set("period", filters.period);

  if (filters.period === "custom") {
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
  }

  if (filters.exam_id) params.set("exam_id", filters.exam_id);
  if (filters.q) params.set("q", filters.q);

  return apiRequest<ExamPerformanceReport>(
    `/admin/dashboard/exam-performance?${params.toString()}`,
    token,
  );
}
