"use client";

import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { getAiFeedback } from "@/lib/ai-feedback-api";
import type { AiFeedback, FeedbackAudience } from "./feedback-contract";

const maxReads = 6;
const pollMs = 5000;
const requestTimeoutMs = 8000;

type Props = {
  audience: FeedbackAudience;
  attemptId: string;
  questionId: string;
  token: string;
  /** Existing authoritative rubric names, reviewer only. */
  rubric?: ReadonlyArray<{ position: number; name: string; points: number }>;
};
type View = AiFeedback | { state: "loading" | "waiting" | "error" | "denied" };
const loading: View = { state: "loading" };

export default function AiFeedbackPanel({ audience, attemptId, questionId, token, rubric }: Props) {
  const [refresh, setRefresh] = useState(0);
  const scope = useMemo(() => ({ audience, attemptId, questionId, token, refresh }),
    [audience, attemptId, questionId, token, refresh]);
  const [stored, setStored] = useState<{ scope: typeof scope; view: View } | null>(null);
  // Never display a result from a previous question or authentication scope.
  const view = stored?.scope === scope ? stored.view : loading;

  useEffect(() => {
    let active = true;
    let reads = 0;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const publish = (view: View) => { if (active) setStored({ scope, view }); };

    async function read() {
      if (!active) return;
      reads += 1;
      const request = new AbortController();
      controller = request;
      timeout = setTimeout(() => {
        request.abort();
        publish({ state: "error" });
      }, requestTimeoutMs);
      try {
        const data = await getAiFeedback(scope.audience, scope.attemptId, scope.questionId, scope.token, request.signal);
        if (!active || request.signal.aborted) return;
        if (data.state === "pending" || data.state === "processing") {
          if (reads >= maxReads) publish({ state: "waiting" });
          else {
            publish(data);
            pollTimer = setTimeout(() => { void read(); }, pollMs);
          }
        } else publish(data);
      } catch (error) {
        if (!active || request.signal.aborted) return;
        publish({ state: error instanceof ApiError && [401, 403, 404].includes(error.status) ? "denied" : "error" });
      } finally {
        clearTimeout(timeout);
      }
    }
    // A microtask avoids dispatching the discarded Strict Mode effect.
    void Promise.resolve().then(read);
    return () => {
      active = false;
      clearTimeout(pollTimer);
      clearTimeout(timeout);
      controller?.abort();
    };
  }, [scope]);

  // A draft never has feedback, and denied access never exposes prior content.
  if (view.state === "not_submitted" || view.state === "denied") return null;

  const messages = {
    loading: "Checking feedback availability…",
    pending: "Your saved response is awaiting AI evaluation. You can continue.",
    processing: "Generating feedback. You can continue without waiting.",
    deferred: "Feedback becomes available after you complete the exam.",
    unavailable: "AI feedback is unavailable. The submitted answer remains eligible for manual grading.",
    waiting: "Feedback is not ready yet. You can continue or check again later.",
    error: "Unable to load AI feedback. The submitted answer is unaffected.",
  };

  return (
    <section aria-label="AI-assisted short-answer feedback" className="min-w-0 space-y-3 rounded-2xl border border-brand-border bg-white p-4 text-brand-text shadow-2xs sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="size-4 shrink-0 text-brand-primary" aria-hidden="true" />
        <h2 className="text-sm font-bold sm:text-base">AI-assisted feedback</h2>
        <span className="rounded-full border border-brand-border bg-brand-surface px-2 py-1 text-xs font-semibold">Provisional</span>
      </div>
      <div aria-live="polite" aria-atomic="true" className="min-w-0 space-y-3 text-sm leading-relaxed">
        {view.state === "ready" ? <>
          <p className="font-semibold">Suggested score: {view.provisional_score} / {view.max_points}</p>
          {view.strengths.trim() && <div className="space-y-1"><h3 className="font-semibold">What you did well</h3><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{view.strengths}</p></div>}
          {view.improvements.trim() && <div className="space-y-1"><h3 className="font-semibold">How to improve</h3><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{view.improvements}</p></div>}
          {audience === "reviewer" && view.criteria && <div className="space-y-2 border-t border-brand-border pt-3">
            <h3 className="font-semibold">Suggested rubric breakdown</h3>
            <ul className="space-y-2">
              {view.criteria.map((criterion) => <li key={criterion.position} className="flex min-w-0 items-start justify-between gap-3">
                <span className="min-w-0 [overflow-wrap:anywhere]">{rubric?.find((item) => item.position === criterion.position && item.points === criterion.max_points)?.name ?? `Criterion ${criterion.position}`}</span>
                <span className="shrink-0 tabular-nums">{criterion.awarded_points} / {criterion.max_points}</span>
              </li>)}
            </ul>
          </div>}
        </> : <p>{messages[view.state]}</p>}
      </div>
      <p className="border-t border-brand-border pt-3 text-xs leading-relaxed">AI suggestions may be inaccurate. Only an authorized reviewer determines the final grade.</p>
      {(view.state === "waiting" || view.state === "error") && <button type="button" onClick={() => setRefresh((value) => value + 1)} className="min-h-11 w-full rounded-xl border border-brand-border px-3 py-2 text-sm font-semibold text-brand-primary hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:w-auto">Check feedback again</button>}
    </section>
  );
}
