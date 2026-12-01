import { apiRequest } from "@/lib/api-client";
import { parseAiFeedback, type AiFeedback, type FeedbackAudience } from "@/features/ai-feedback/feedback-contract";

export async function getAiFeedback(
  audience: FeedbackAudience,
  attemptId: string,
  questionId: string,
  token: string,
  signal: AbortSignal,
): Promise<AiFeedback> {
  const attempt = encodeURIComponent(attemptId);
  const question = encodeURIComponent(questionId);
  const path = audience === "reviewer"
    ? `/admin/grading/responses/${attempt}/${question}/ai-feedback`
    : `/exams/${attempt}/responses/${question}/ai-feedback`;
  const value = await apiRequest<unknown>(path, token, { method: "GET", signal });
  return parseAiFeedback(value, audience);
}
