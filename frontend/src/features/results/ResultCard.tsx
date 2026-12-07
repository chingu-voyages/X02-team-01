import { ClipboardCheck, Clock } from "lucide-react";
import PageHeader, {
  type PageHeaderAction,
} from "@/components/layouts/PageHeader";
import { formatScorePercent } from "@/lib/format-score-percent";
import CompactResultCard from "./CompactResultCard";
import ResultSummaryCard from "./ResultSummaryCard";

interface ResultCardProps {
  scorePercent: number | null;
  correctCount: number;
  incorrectCount: number;
  isPassed: boolean | null;
  passingScorePercent: number | null;
  categoryTitle?: string;
  onReviewAnswers?: () => void;
  reviewHref?: string;
  isGradingComplete?: boolean;
  pendingManualGradingCount?: number;
  questionCount?: number;
  hasManualGrading?: boolean;
}

export default function ResultCard({
  scorePercent,
  correctCount,
  incorrectCount,
  isPassed,
  passingScorePercent,
  onReviewAnswers,
  reviewHref,
  isGradingComplete = true,
  pendingManualGradingCount = 0,
  questionCount,
  hasManualGrading = false,
}: ResultCardProps) {
  const totalQuestions = questionCount ?? correctCount + incorrectCount;
  const awaitingReview = !isGradingComplete;

  const title = awaitingReview
    ? "Written responses awaiting review"
    : "Practice exam complete";

  const reviewAction: PageHeaderAction | undefined = reviewHref
    ? {
        label: "Review Answers",
        href: reviewHref,
        icon: <ClipboardCheck aria-hidden="true" className="size-4" />,
      }
    : onReviewAnswers
      ? {
          label: "Review Answers",
          onClick: onReviewAnswers,
          icon: <ClipboardCheck aria-hidden="true" className="size-4" />,
        }
      : undefined;

  return (
    <section aria-label={title} className="w-full space-y-6 text-brand-text">
      <PageHeader
        title={title}
        subtitle={
          awaitingReview
            ? "Your final result will be available when grading is complete."
            : "Results are based on graded answers and the exam's passing threshold."
        }
        secondaryAction={{
          label: "Back to practice exams",
          href: "/categories",
        }}
        primaryAction={reviewAction}
      />

      {awaitingReview ? (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-5 py-4 shadow-2xs sm:flex-row sm:items-center sm:gap-6">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3.5">
            <p
              role="status"
              className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border border-amber-300/70 bg-amber-100/90 px-3 py-1 text-xs font-bold text-amber-900"
            >
              <Clock aria-hidden="true" className="size-3.5" />
              Awaiting review
            </p>
            <p className="text-sm leading-6 text-amber-950/85">
              {pendingManualGradingCount > 0
                ? `${pendingManualGradingCount} written response${pendingManualGradingCount === 1 ? "" : "s"} must receive a final human grade before the result is complete.`
                : "Grading is still in progress."}{" "}
              Your final pass/fail result is withheld until grading is complete.
            </p>
          </div>

          {scorePercent !== null && (
            <p className="shrink-0 rounded-xl border border-amber-200 bg-white/90 px-3.5 py-2 text-sm font-semibold tabular-nums text-brand-text">
              Provisional score: {formatScorePercent(scorePercent)} (not final)
            </p>
          )}
        </div>
      ) : (
        <>
          <CompactResultCard
            scorePercent={scorePercent}
            correctCount={correctCount}
            incorrectCount={incorrectCount}
            isPassed={isPassed}
            passingScorePercent={passingScorePercent}
          />

          <ResultSummaryCard
            scorePercent={scorePercent}
            correctCount={correctCount}
            incorrectCount={incorrectCount}
            totalQuestions={totalQuestions}
            isPassed={isPassed}
            passingScorePercent={passingScorePercent}
            hasManualGrading={hasManualGrading}
          />
        </>
      )}
    </section>
  );
}
