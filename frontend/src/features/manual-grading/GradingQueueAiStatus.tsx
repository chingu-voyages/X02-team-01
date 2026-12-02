import { ClipboardCheck, Clock, Info, Sparkles } from "lucide-react";
import type { PendingManualResponse } from "@/types/exam-api.types";
import { queueFeedbackGroup } from "./grading-queue-filters";
import { queueSuggestedScore } from "./grading-queue-presentation";

const states = {
  ready: { label: "AI feedback ready", icon: Sparkles },
  waiting: { label: "Awaiting AI feedback", icon: Clock },
  manual: { label: "Manual review only", icon: ClipboardCheck },
  withheld: { label: "Feedback withheld", icon: Info },
  unknown: { label: "AI status unavailable", icon: Info },
};

export default function GradingQueueAiStatus({ item, canSeeAiScore }: {
  item: PendingManualResponse;
  canSeeAiScore: boolean;
}) {
  const group = queueFeedbackGroup(item);
  const { label, icon: Icon } = states[group];
  const score = queueSuggestedScore(item, canSeeAiScore);
  return (
    <div className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 ${group === "ready" ? "border-brand-primary/30 bg-brand-primary/5" : "border-brand-border bg-brand-surface/55"}`}>
      <div className="flex items-center gap-2 text-sm font-semibold text-brand-primary">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        <span>{group === "waiting" && item.ai_feedback_state === "processing" ? "Generating feedback" : label}</span>
      </div>
      {score !== null && (
        <div className="mt-2 border-t border-brand-border pt-2">
          <p className="text-xs font-medium text-brand-text/80">AI suggested score · Provisional</p>
          <p className="text-lg font-semibold tabular-nums text-brand-primary">{score} / {item.max_points}</p>
          <p className="text-xs text-brand-text/75">Not an official grade</p>
        </div>
      )}
    </div>
  );
}
