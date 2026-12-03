"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ClipboardCheck,
  Clock,
  Lightbulb,
  LoaderCircle,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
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

// Use the same brand tokens and card patterns as the exam and results screens.
function FeedbackSection({ icon: Icon, heading, content }: {
  icon: LucideIcon;
  heading: string;
  content: string;
}) {
  if (!content.trim()) return null;

  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-secondary/45 text-brand-primary">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <div className="min-w-0 space-y-1">
        <h3 className="font-semibold">{heading}</h3>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{content}</p>
      </div>
    </div>
  );
}

const statusPresentation = {
  loading: { heading: "Checking feedback", icon: LoaderCircle },
  pending: { heading: "Awaiting evaluation", icon: Clock },
  processing: { heading: "Generating feedback", icon: LoaderCircle },
  deferred: { heading: "Feedback deferred", icon: Lock },
  unavailable: { heading: "Manual review", icon: ClipboardCheck },
  waiting: { heading: "Awaiting evaluation", icon: Clock },
  error: { heading: "Feedback unavailable", icon: AlertCircle },
};

export default function AiFeedbackPanel({ audience, attemptId, questionId, token, rubric }: Props) {
  const [refresh, setRefresh] = useState(0);
  const scope = useMemo(() => ({ audience, attemptId, questionId, token, refresh }),
    [audience, attemptId, questionId, token, refresh]);
  const [stored, setStored] = useState<{ scope: typeof scope; view: View } | null>(null);
  // Never display a result from a previous question or authentication scope.
  const view = stored?.scope === scope ? stored.view : loading;

  // Disconnect and invalidate feedback before a cached route can be revealed.
  // Matching props alone do not establish that a restored view is authorized.
  useLayoutEffect(() => {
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
      // A restored panel must wait for a fresh authorized read, even when its
      // audience, attempt, question and token have not changed.
      setStored(null);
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

  const showScore = audience === "administrator";
  const status = view.state === "ready" ? null : statusPresentation[view.state];
  const StatusIcon = status?.icon;

  return (
    <section
      aria-label="AI-assisted short-answer feedback"
      className="min-w-0 overflow-hidden rounded-2xl border border-brand-secondary bg-brand-surface text-brand-text shadow-2xs"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3 bg-linear-to-br from-brand-primary to-brand-primary-dark p-4 text-white sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 basis-36 space-y-0.5">
          <h2 className="text-base font-bold">AI-assisted feedback</h2>
          <p className="text-xs leading-relaxed text-white/90">
            {audience !== "learner" ? "Review assistance" : "Personalized learning guidance"}
          </p>
        </div>
        <span className="rounded-full bg-brand-secondary px-2.5 py-1 text-xs font-bold text-brand-primary-dark">
          Provisional
        </span>
      </div>

      <div className="min-w-0 space-y-4 p-4 sm:p-5">
        <div aria-live="polite" aria-atomic="true" className="min-w-0 space-y-4 text-sm leading-relaxed">
          {view.state === "ready" ? (
            <>
              {showScore && view.provisional_score !== undefined && view.max_points !== undefined && (
                <div className="min-w-0 space-y-1 rounded-xl border border-brand-border bg-white p-3 sm:p-4">
                  <p className="text-base font-bold tabular-nums text-brand-primary sm:text-lg">
                    Suggested score: {view.provisional_score} / {view.max_points}
                  </p>
                  <p className="text-xs text-brand-text/75">Not an official grade</p>
                </div>
              )}
              {showScore && view.strengths && (
                <FeedbackSection icon={MessageSquare} heading="What they did well" content={view.strengths} />
              )}
              <FeedbackSection icon={Lightbulb} heading={showScore ? "Suggested improvements" : "How to improve"} content={view.improvements.trim() || "No specific improvements suggested."} />
              {showScore && view.criteria && (
                <div className="space-y-2 border-t border-brand-secondary pt-3">
                  <h3 className="font-semibold text-brand-primary">Suggested rubric breakdown</h3>
                  <ul className="space-y-2">
                    {view.criteria.map((criterion) => (
                      <li key={criterion.position} className="flex min-w-0 items-start justify-between gap-3 rounded-xl border border-brand-border bg-white px-3 py-2.5">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {rubric?.find((item) => item.position === criterion.position && item.points === criterion.max_points)?.name ?? `Criterion ${criterion.position}`}
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-brand-primary">
                          {criterion.awarded_points} / {criterion.max_points}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="flex min-w-0 items-start gap-3">
              {StatusIcon && (
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-secondary/45 text-brand-primary">
                  <StatusIcon aria-hidden="true" className="size-5" />
                </span>
              )}
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold">{status?.heading}</h3>
                <p>{messages[view.state]}</p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-start gap-2 border-t border-brand-secondary pt-3">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-primary" />
          <p className="text-xs leading-relaxed text-brand-text/80">AI suggestions may be inaccurate. Only an authorized reviewer determines the final grade.</p>
        </div>
        {(view.state === "waiting" || view.state === "error") && (
          <button type="button" onClick={() => setRefresh((value) => value + 1)} className="min-h-11 w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-brand-primary transition-colors hover:bg-brand-secondary/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:w-auto">
            Check feedback again
          </button>
        )}
      </div>
    </section>
  );
}
