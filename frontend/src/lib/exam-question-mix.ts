/** JHEP-225: pure form validation; absent legacy counts are never assumed zero. */
export type QuestionTypeCounts = {
  multiple_choice: number;
  short_answer: number;
  essay: number;
};
export type QuestionMixValidation = {
  counts: QuestionTypeCounts | null;
  error: string;
  field: "total" | "short_answer" | "essay" | null;
};

function wholeCount(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 && number <= 100 ? number : null;
}

export function validateQuestionMix(
  totalText: string,
  shortText: string,
  essayText: string,
): QuestionMixValidation {
  const total = wholeCount(totalText);
  const short = wholeCount(shortText);
  const essay = wholeCount(essayText);
  if (total === null || total < 1) {
    return { counts: null, error: "Enter a total question count from 1 to 100.", field: "total" };
  }
  if (short === null) {
    return { counts: null, error: "Enter a whole number from 0 to 100 for short answers.", field: "short_answer" };
  }
  if (essay === null) {
    return { counts: null, error: "Enter a whole number from 0 to 100 for essays.", field: "essay" };
  }
  if (short + essay > total) {
    return {
      counts: null,
      error: `Short answers and essays total ${short + essay}, exceeding ${total} questions. Reduce a written count or increase the total.`,
      field: "short_answer",
    };
  }
  return { counts: { multiple_choice: total - short - essay, short_answer: short, essay }, error: "", field: null };
}

export function questionMixSummary(counts: QuestionTypeCounts): string {
  return `${counts.multiple_choice} multiple choice, ${counts.short_answer} short answers, ${counts.essay} essays`;
}

export function savedQuestionMixSummary(exam: {
  question_count: number | null;
  short_answer_count?: number | null;
  essay_count?: number | null;
}): string {
  if ((exam.short_answer_count ?? null) === null && (exam.essay_count ?? null) === null) {
    return "Automatic mix (existing exam)";
  }
  if ((exam.short_answer_count ?? null) === null || (exam.essay_count ?? null) === null) return "Question mix unavailable";
  const validated = validateQuestionMix(
    String(exam.question_count ?? ""), String(exam.short_answer_count), String(exam.essay_count),
  );
  return validated.counts ? questionMixSummary(validated.counts) : "Question mix unavailable";
}
