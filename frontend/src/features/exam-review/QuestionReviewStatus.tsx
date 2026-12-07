import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileQuestion,
  Minus,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { ReviewStatus } from "@/types/exam-review.types";

export const statusInfo = {
  correct: {
    label: "Correct",
    Icon: CheckCircle2,
    color: "border border-emerald-200 bg-emerald-100 text-emerald-900",
  },
  incorrect: {
    label: "Incorrect",
    Icon: XCircle,
    color: "border border-rose-200 bg-rose-100 text-rose-900",
  },
  unanswered: {
    label: "Unanswered",
    Icon: Minus,
    color: "border border-slate-200 bg-slate-100 text-slate-800",
  },
  pending_manual_grading: {
    label: "Pending Grading",
    Icon: Clock,
    color: "border border-amber-200 bg-amber-100 text-amber-900",
  },
  manually_graded: {
    label: "Manually graded",
    Icon: ClipboardCheck,
    color: "border border-blue-200 bg-blue-100 text-blue-900",
  },
  unavailable: {
    label: "Not graded",
    Icon: FileQuestion,
    color: "border border-slate-200 bg-slate-100 text-slate-800",
  },
} satisfies Record<
  ReviewStatus,
  { label: string; Icon: LucideIcon; color: string }
>;

export default function QuestionReviewStatus({
  status,
}: {
  status: ReviewStatus;
}) {
  const { label, Icon, color } = statusInfo[status];
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold shadow-2xs ${color}`}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
