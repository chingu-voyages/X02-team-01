import { MessageSquareWarning } from "lucide-react";

export default function QuestionReviewFeedback({ note }: { note: string }) {
  return (
    <div className="rounded-2xl border border-brand-accent/40 bg-brand-accent-tint/50 p-4 text-sm text-brand-text shadow-2xs sm:p-5">
      <p className="flex items-center gap-2 font-bold text-amber-950">
        <MessageSquareWarning
          aria-hidden="true"
          className="size-4 shrink-0 text-amber-900"
        />
        <span>Administrator feedback</span>
      </p>
      <p className="mt-2 whitespace-pre-wrap leading-6 text-brand-text/90 wrap-anywhere">
        {note}
      </p>
    </div>
  );
}
