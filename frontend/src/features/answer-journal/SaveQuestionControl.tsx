"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  LoaderCircle,
} from "lucide-react";

import { useAuth } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
import {
  getSavedQuestionState,
  journalError,
  removeJournalQuestion,
  saveJournalQuestion,
} from "@/lib/journal";
import type { SavedQuestionState } from "@/types/journal.types";

interface Props {
  attemptId: string;
  questionVersionId: string;
  accessToken: string;
}

type State =
  | { kind: "loading" }
  | { kind: "ready"; value: SavedQuestionState; busy: boolean; notice: string }
  | { kind: "error"; message: string; retryable: boolean };

const baseButtonStyle =
  "inline-flex min-h-11 min-w-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-wait disabled:opacity-60 sm:w-auto";

const unsavedButtonStyle = `${baseButtonStyle} bg-brand-primary text-white shadow-2xs hover:bg-brand-primary/90`;

const savedOrOutlineButtonStyle = `${baseButtonStyle} border border-brand-primary/40 bg-white text-brand-primary hover:bg-brand-surface`;

export default function SaveQuestionControl(props: Props) {
  // Scope all state and pending requests to this exact account/attempt/version.
  return (
    <ScopedSaveQuestionControl
      key={JSON.stringify([
        props.accessToken,
        props.attemptId,
        props.questionVersionId,
      ])}
      {...props}
    />
  );
}

function ScopedSaveQuestionControl({
  attemptId,
  questionVersionId,
  accessToken,
}: Props) {
  const { logout } = useAuth();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const mutation = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const value = await getSavedQuestionState(
          attemptId,
          questionVersionId,
          accessToken,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setState({
            kind: "ready",
            value,
            busy: false,
            notice: value.saved ? "Saved to your journal." : "",
          });
        }
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setState({ kind: "error", ...journalError(error) });
        if (error instanceof ApiError && error.status === 401) logout();
      }
    }
    void load();
    return () => {
      controller.abort();
      mutation.current?.abort();
    };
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
        await removeJournalQuestion(
          attemptId,
          questionVersionId,
          accessToken,
          controller.signal,
        );
        value = { saved: false, entry_id: null, saved_at: null };
      } else {
        value = await saveJournalQuestion(
          attemptId,
          questionVersionId,
          accessToken,
          controller.signal,
        );
      }
      if (controller.signal.aborted) return;
      setState({
        kind: "ready",
        value,
        busy: false,
        notice: value.saved
          ? "Saved to your journal."
          : "Removed from your journal. Your exam and score are unchanged.",
      });
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      // A lost response may still have committed. Re-read before another write.
      setState({ kind: "error", ...journalError(error, true) });
      if (error instanceof ApiError && error.status === 401) logout();
    } finally {
      if (mutation.current === controller) mutation.current = null;
    }
  }

  const isSaved = state.kind === "ready" && state.value.saved;

  return (
    <section
      aria-label="Save this question"
      className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs"
    >
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
              isSaved
                ? "bg-emerald-50 text-emerald-700"
                : "bg-brand-surface text-brand-primary"
            }`}
          >
            {isSaved ? (
              <BookmarkCheck aria-hidden="true" className="size-4" />
            ) : (
              <Bookmark aria-hidden="true" className="size-4" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-brand-text sm:text-base">
              Practice this question again later
            </h2>
            <p className="mt-0.5 text-xs text-brand-text/75 sm:text-sm">
              Save it to your journal without changing your answer or score.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {state.kind === "loading" ? (
            <button
              type="button"
              disabled
              className={savedOrOutlineButtonStyle}
            >
              <LoaderCircle
                aria-hidden="true"
                className="size-4 shrink-0 motion-safe:animate-spin"
              />
              Checking saved status
            </button>
          ) : state.kind === "ready" ? (
            <button
              type="button"
              disabled={state.busy}
              onClick={() => void toggle()}
              className={
                state.value.saved
                  ? savedOrOutlineButtonStyle
                  : unsavedButtonStyle
              }
            >
              {state.busy ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 shrink-0 motion-safe:animate-spin"
                />
              ) : state.value.saved ? (
                <BookmarkCheck aria-hidden="true" className="size-4 shrink-0" />
              ) : (
                <Bookmark aria-hidden="true" className="size-4 shrink-0" />
              )}
              {state.busy
                ? state.value.saved
                  ? "Removing..."
                  : "Saving..."
                : state.value.saved
                  ? "Remove saved question"
                  : "Save question"}
            </button>
          ) : state.retryable ? (
            <button
              type="button"
              className={savedOrOutlineButtonStyle}
              onClick={() => {
                setState({ kind: "loading" });
                setRetry((value) => value + 1);
              }}
            >
              Check saved status
            </button>
          ) : null}
        </div>
      </div>

      {state.kind === "error" && (
        <p
          role="alert"
          className="border-t border-rose-100 bg-rose-50/60 px-4 py-2 text-xs font-medium text-red-800 sm:px-5 sm:text-sm"
        >
          {state.message}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/70 bg-brand-surface/40 px-4 py-2 sm:px-5">
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="text-xs font-medium text-brand-text/75 sm:text-sm"
        >
          {state.kind === "loading"
            ? "Loading saved status..."
            : state.kind === "ready"
              ? state.notice
              : ""}
        </p>
        <Link
          href="/journal"
          prefetch={false}
          className="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:text-sm"
        >
          Open journal
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
    </section>
  );
}
