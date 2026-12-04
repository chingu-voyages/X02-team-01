import { ClipboardList, ClipboardCheck, Clock, Sparkles } from "lucide-react";
import type { PendingManualResponse } from "@/types/exam-api.types";
import { queueSummary } from "./grading-queue-presentation";

export default function GradingQueueSummary({ items }: { items: readonly PendingManualResponse[] }) {
  const counts = queueSummary(items);
  const metrics = [
    { label: "Awaiting review", count: counts.total, icon: ClipboardList },
    { label: "AI feedback ready", count: counts.ready, icon: Sparkles },
    { label: "Awaiting AI feedback", count: counts.waiting, icon: Clock },
    { label: "Manual review only", count: counts.manual, icon: ClipboardCheck },
  ];
  return (
    <section aria-label="Grading queue summary" className="space-y-2">
      <p className="text-xs text-brand-text/75">Summary for the selected response type, before search and filters</p>
      <dl className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4 sm:gap-3">
        {metrics.map(({ label, count, icon: Icon }) => (
          <div key={label} className="min-w-0 rounded-xl border border-brand-border bg-white p-3 shadow-2xs sm:p-4">
            <dt className="flex min-w-0 flex-col gap-2 text-xs font-medium text-brand-text/80 sm:flex-row sm:items-center">
              <Icon aria-hidden="true" className="size-5 shrink-0 text-brand-primary" />
              <span>{label}</span>
            </dt>
            <dd className="mt-2 text-2xl font-semibold tabular-nums text-brand-primary">{count}</dd>
          </div>
        ))}
      </dl>
      {(counts.withheld > 0 || counts.unknown > 0) && (
        <p className="text-xs text-brand-text/75">Other responses: {counts.withheld} withheld · {counts.unknown} status unavailable</p>
      )}
    </section>
  );
}
