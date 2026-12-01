import { apiRequest } from "@/shared/api/api-client";
import type { QuestionTypeCounts } from "@/features/admin/exam-management/domain/exam-question-mix";

export type QuestionTypeAvailability = QuestionTypeCounts & {
  certification_id: string;
  category_id: string;
  certification_published: boolean;
  category_published: boolean;
};

export async function getQuestionTypeAvailability(
  token: string,
  certificationId: string,
  categoryId: string,
): Promise<QuestionTypeAvailability> {
  const query = new URLSearchParams({ certification_id: certificationId, category_id: categoryId });
  const result = await apiRequest<unknown>(
    `/admin/practice-exams/question-availability?${query.toString()}`, token, { method: "GET" },
  );
  if (!result || typeof result !== "object") throw new Error("Question availability could not be verified.");
  const record = result as Record<string, unknown>;
  if (record.certification_id !== certificationId || record.category_id !== categoryId ||
      typeof record.certification_published !== "boolean" || typeof record.category_published !== "boolean" ||
      !["multiple_choice", "short_answer", "essay"].every((kind) =>
        typeof record[kind] === "number" && Number.isSafeInteger(record[kind]) && record[kind] >= 0)) {
    throw new Error("Question availability could not be verified. Retry the check.");
  }
  return result as QuestionTypeAvailability;
}
