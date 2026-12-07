import type { FeedbackEntry } from "@/types/exam-api.types";

interface FeedbackCardProps {
  isShortAnswer: boolean;
  isMultiple?: boolean;
  selectedOptionIds?: string[];
  feedback?: FeedbackEntry;
}

export default function FeedbackCard({
  isShortAnswer,
  isMultiple = false,
  selectedOptionIds = [],
  feedback,
}: FeedbackCardProps) {
  const hasBooleanVerdict = typeof feedback?.is_correct === "boolean";

  const containerStyle = hasBooleanVerdict
    ? feedback?.is_correct
      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
      : "border-red-300 bg-red-50 text-red-950"
    : "border-brand-border bg-brand-surface text-brand-text";

  const totalCorrectCount = feedback?.correct_option_ids?.length ?? 0;
  const selectedCorrectCount =
    isMultiple && feedback?.feedback_released && totalCorrectCount > 0
      ? selectedOptionIds.filter((id) =>
          feedback.correct_option_ids.includes(id),
        ).length
      : 0;

  const isPartialOrMissedMultiple =
    isMultiple &&
    feedback?.is_correct === false &&
    Boolean(feedback?.feedback_released) &&
    totalCorrectCount > 0 &&
    selectedCorrectCount < totalCorrectCount;

  const headingText = isShortAnswer
    ? "Answer recorded."
    : typeof feedback?.is_correct === "boolean"
      ? feedback.is_correct
        ? "Correct answer."
        : isPartialOrMissedMultiple
          ? "Incorrect answer — not all correct answers selected."
          : "Incorrect answer."
      : "Answer submitted.";

  return (
    <div
      role="status"
      className={`mt-5 rounded-xl border p-4 text-sm ${containerStyle}`}
    >
      <p className="font-semibold">{headingText}</p>
      {isPartialOrMissedMultiple && (
        <p className="mt-1.5 leading-5">
          You selected {selectedCorrectCount} of {totalCorrectCount} correct
          answers.
        </p>
      )}
      {feedback?.explanation ? (
        <p className="mt-2 leading-5">
          <span className="font-semibold">Explanation:</span>{" "}
          {feedback.explanation}
        </p>
      ) : (
        <p className="mt-2 leading-5 opacity-80">
          {isShortAnswer
            ? "Short answers are not automatically graded."
            : "Your submitted answer is locked for this attempt."}
        </p>
      )}
    </div>
  );
}