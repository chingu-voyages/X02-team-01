"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, LoaderCircle } from "lucide-react";
import { useAuth } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import { getSavedQuestionState, journalError, removeJournalQuestion, saveJournalQuestion } from "@/lib/journal";
import type { SavedQuestionState } from "@/types/journal.types";

interface Props { attemptId: string; questionVersionId: string; accessToken: string }
type State =
  | { kind: "loading" }
  | { kind: "ready"; value: SavedQuestionState; busy: boolean; notice: string }
  | { kind: "error"; message: string; retryable: boolean };
const buttonStyle = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-primary px-4 py-2 text-sm font-semibold text-brand-primary hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-wait disabled:opacity-60 sm:w-auto";

export default function SaveQuestionControl(props: Props) {
  // Scope all state and pending requests to this exact account/attempt/version.
  return <ScopedSaveQuestionControl key={JSON.stringify([props.accessToken, props.attemptId, props.questionVersionId])} {...props} />;
}

function ScopedSaveQuestionControl({ attemptId, questionVersionId, accessToken }: Props) {
  const { logout } = useAuth();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const mutation = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const value = await getSavedQuestionState(attemptId, questionVersionId, accessToken, controller.signal);
        if (!controller.signal.aborted) setState({ kind: "ready", value, busy: false, notice: value.saved ? "Saved to your journal." : "" });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setState({ kind: "error", ...journalError(error) });
        if (error instanceof ApiError && error.status === 401) logout();
      }
    }
    void load();
    return () => { controller.abort(); mutation.current?.abort(); };
  }, [attemptId, questionVersionId, accessToken, retry, logout]);

  async function toggle() {
    // Ref lock closes the gap before React commits the disabled button state.
    if (state.kind !== "ready" || state.busy || mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    const removing = state.value.saved;
    setState({ ...state, busy: true, notice: "" });
    try {
      let value: SavedQuestionState;
      if (removing) {
        await removeJournalQuestion(attemptId, questionVersionId, accessToken, controller.signal);
        value = { saved: false, entry_id: null, saved_at: null };
      } else {
        value = await saveJournalQuestion(attemptId, questionVersionId, accessToken, controller.signal);
      }
      if (controller.signal.aborted) return;
      setState({ kind: "ready", value, busy: false,
        notice: value.saved ? "Saved to your journal." : "Removed from your journal. Your exam and score are unchanged." });
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      // A lost response may still have committed. Re-read before another write.
      setState({ kind: "error", ...journalError(error, true) });
      if (error instanceof ApiError && error.status === 401) logout();
    } finally {
      if (mutation.current === controller) mutation.current = null;
    }
  }

  return (
    <section aria-label="Save this question" className="space-y-3 rounded-xl border border-brand-border bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-semibold">Practice this question again later</h2>
          <p className="mt-1 text-sm text-brand-text/80">Save it to your journal without changing your answer or score.</p>
        </div>
        {state.kind === "loading" ? (
          <button type="button" disabled className={buttonStyle}><LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />Checking saved status</button>
        ) : state.kind === "ready" ? (
          <button type="button" disabled={state.busy} onClick={() => void toggle()} className={buttonStyle}>
            {state.busy ? <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" /> : state.value.saved ? <BookmarkCheck aria-hidden="true" className="size-4 shrink-0" /> : <Bookmark aria-hidden="true" className="size-4 shrink-0" />}
            {state.busy ? (state.value.saved ? "Removing..." : "Saving...") : state.value.saved ? "Remove saved question" : "Save question"}
          </button>
        ) : state.retryable ? (
          <button type="button" className={buttonStyle} onClick={() => { setState({ kind: "loading" }); setRetry((value) => value + 1); }}>Check saved status</button>
        ) : null}
      </div>
      {state.kind === "error" && <p role="alert" className="text-sm text-red-800">{state.message}</p>}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <p role="status" aria-live="polite" aria-atomic="true" className="text-sm text-brand-text/80">{state.kind === "loading" ? "Loading saved status..." : state.kind === "ready" ? state.notice : ""}</p>
        <Link href="/journal" prefetch={false} className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-brand-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">Open journal</Link>
      </div>
    </section>
  );
}
