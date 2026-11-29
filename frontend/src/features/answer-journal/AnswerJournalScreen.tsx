"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Bookmark, ChevronLeft, ChevronRight, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthProvider";
import QuestionReviewStatus from "@/features/exam-review/QuestionReviewStatus";
import { ApiError } from "@/lib/api-client";
import { formatJournalDate, getJournal, journalError, journalPageSize, journalReviewHref, parseJournalOffset, removeJournalEntry } from "@/lib/journal";
import type { SavedQuestion, SavedQuestionPage } from "@/types/journal.types";

interface Props { accessToken: string; initialOffset?: number }
type Query = { offset: number; revision: number };
type Result = { kind: "success"; page: SavedQuestionPage } | { kind: "error"; message: string; retryable: boolean };
type LoadState = Query & { result: Result };
type Removal = { id: string; pending: boolean; error: string | null };
const controlStyle = "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-primary hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-not-allowed disabled:opacity-50";
const questionTypeLabel = { multiple_choice: "Multiple choice", short_answer: "Short answer", essay: "Essay" };

export default function AnswerJournalScreen({ accessToken, initialOffset = 0 }: Props) {
  const offset = parseJournalOffset(String(initialOffset));
  return <ScopedAnswerJournalScreen key={JSON.stringify([accessToken, offset])} accessToken={accessToken} initialOffset={offset} />;
}

function ScopedAnswerJournalScreen({ accessToken, initialOffset = 0 }: Props) {
  const { logout } = useAuth();
  const [query, setQuery] = useState<Query>({ offset: initialOffset, revision: 0 });
  const [state, setState] = useState<LoadState | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const mutation = useRef<AbortController | null>(null);
  const result = state?.offset === query.offset && state.revision === query.revision ? state.result : null;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const page = await getJournal(accessToken, query.offset, controller.signal);
        if (controller.signal.aborted) return;
        // Another tab may have removed the last item on this page.
        if (page.items.length === 0 && query.offset > 0) {
          const lastOffset = Math.floor(Math.max(0, page.total - 1) / journalPageSize) * journalPageSize;
          if (lastOffset < query.offset) {
            setQuery((current) => ({ offset: lastOffset, revision: current.revision + 1 }));
            return;
          }
        }
        if (page.items.length === 0 && page.total > 0) {
          setState({ ...query, result: { kind: "error", message: "Your journal changed while loading. Please refresh to see your saved questions.", retryable: true } });
          return;
        }
        setState({ ...query, result: { kind: "success", page } });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setState({ ...query, result: { kind: "error", ...journalError(error) } });
        if (error instanceof ApiError && error.status === 401) logout();
      }
    }
    void load();
    return () => controller.abort();
  }, [accessToken, query, logout]);

  useEffect(() => () => mutation.current?.abort(), []);

  function refresh(offset = query.offset) {
    if (mutation.current) return;
    setRemoval(null);
    setQuery((current) => ({ offset, revision: current.revision + 1 }));
  }

  async function remove(entry: SavedQuestion) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setRemoval({ id: entry.id, pending: true, error: null });
    setNotice("");
    try {
      try {
        await removeJournalEntry(entry.id, accessToken, controller.signal);
      } catch (error: unknown) {
        // An entry already removed in another tab is already in the desired state.
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
      if (controller.signal.aborted) return;
      setRemoval(null);
      setNotice(`Question ${entry.position} removed from your journal. Your exam and score are unchanged.`);
      setQuery((current) => ({ ...current, revision: current.revision + 1 }));
      heading.current?.focus();
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      setRemoval({ id: entry.id, pending: false, error: error instanceof ApiError && error.status === 401
        ? "Your session has expired. Please sign in again."
        : "We could not confirm removal. Retry removal or cancel and refresh your journal. Your exam and score are unchanged." });
      if (error instanceof ApiError && error.status === 401) logout();
    } finally {
      if (mutation.current === controller) mutation.current = null;
    }
  }

  const busy = removal?.pending === true;
  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <header className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <h1 ref={heading} tabIndex={-1} className="rounded text-2xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-primary sm:text-3xl">My Answer Journal</h1>
          <p className="max-w-2xl text-sm text-brand-text/80 sm:text-base">Questions you saved from completed exams. Revisit your original answers and feedback whenever you need them.</p>
          <p className="text-sm text-brand-text/80">Saved questions are separate from flags used during an exam.</p>
        </div>
        <button type="button" onClick={() => refresh()} disabled={!result || busy || (result.kind === "error" && !result.retryable)} className={`${controlStyle} w-full shrink-0 sm:w-auto`}>
          <RefreshCw aria-hidden="true" className="size-4" />Refresh journal
        </button>
      </header>
      <p role="status" aria-live="polite" aria-atomic="true" className="text-sm text-brand-text/80">{notice}</p>
      {!result ? (
        <p role="status" className="rounded-xl border border-brand-border bg-white p-6">Loading your saved questions...</p>
      ) : result.kind === "error" ? (
        <section className="space-y-4 rounded-xl border border-brand-border bg-white p-5 sm:p-6">
          <p role="alert" className="text-sm text-red-800">{result.message}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            {result.retryable && <button type="button" className={controlStyle} onClick={() => refresh()}>Retry loading journal</button>}
            <Link href="/history" prefetch={false} className={controlStyle}>Go to exam history</Link>
          </div>
        </section>
      ) : result.page.total === 0 ? (
        <section aria-labelledby="journal-empty-title" className="space-y-4 rounded-2xl border border-brand-border bg-white p-6 sm:p-8">
          <Bookmark className="size-8 text-brand-primary" aria-hidden="true" />
          <h2 id="journal-empty-title" className="text-xl font-semibold">No saved questions yet</h2>
          <p className="max-w-xl text-sm text-brand-text/80">Open a completed exam in My History, review a question, and choose Save question. It will be here the next time you sign in.</p>
          <Link href="/history" prefetch={false} className={`${controlStyle} w-full sm:w-auto`}>Review completed exams</Link>
        </section>
      ) : (
        <>
          <p aria-live="polite" className="text-sm font-medium text-brand-text/80">
            Showing {result.page.offset + 1}–{result.page.offset + result.page.items.length} of {result.page.total} saved {result.page.total === 1 ? "question" : "questions"} · Newest saved first
          </p>
          <ul aria-label="Saved questions" className="space-y-4">
            {result.page.items.map((entry) => (
              <JournalCard key={entry.id} entry={entry} offset={result.page.offset} busy={busy}
                removal={removal?.id === entry.id ? removal : null} onRemove={() => void remove(entry)}
                onCancel={() => setRemoval(null)} />
            ))}
          </ul>
          <nav aria-label="Journal pages" className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" disabled={result.page.offset === 0 || busy} className={controlStyle}
              onClick={() => { refresh(Math.max(0, query.offset - journalPageSize)); heading.current?.focus(); }}>
              <ChevronLeft aria-hidden="true" className="size-4" />Previous page
            </button>
            <span className="text-sm text-brand-text/80">Page {Math.floor(result.page.offset / journalPageSize) + 1} of {Math.max(1, Math.ceil(result.page.total / journalPageSize))}</span>
            <button type="button" disabled={result.page.offset + result.page.items.length >= result.page.total || busy} className={controlStyle}
              onClick={() => { refresh(query.offset + journalPageSize); heading.current?.focus(); }}>
              Next page<ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </nav>
        </>
      )}
    </div>
  );
}

interface CardProps {
  entry: SavedQuestion;
  offset: number;
  busy: boolean;
  removal: Removal | null;
  onRemove: () => void;
  onCancel: () => void;
}
function JournalCard({ entry, offset, busy, removal, onRemove, onCancel }: CardProps) {
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function cancel() {
    setConfirming(false);
    onCancel();
    trigger.current?.focus();
  }
  return (
    <li className="min-w-0">
      <article aria-labelledby={`${id}-title`} className="min-w-0 space-y-4 rounded-2xl border border-brand-border bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-brand-text/80">Question {entry.position} of {entry.question_count} · {questionTypeLabel[entry.question_type]}</p>
          <QuestionReviewStatus status={entry.status} />
        </div>
        <h2 id={`${id}-title`} className="text-base leading-relaxed font-semibold [overflow-wrap:anywhere] sm:text-lg">{entry.preview}</h2>
        <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div className="min-w-0"><dt className="text-brand-text/70">Source exam</dt><dd className="mt-1 font-medium [overflow-wrap:anywhere]">{entry.source_exam_name}</dd><dd className="mt-1 text-brand-text/80 [overflow-wrap:anywhere]">{entry.certification_name}</dd></div>
          <div className="min-w-0"><dt className="text-brand-text/70">Original attempt</dt><dd className="mt-1">{formatJournalDate(entry.submitted_at)}</dd><dd className="mt-1 text-brand-text/80" title={entry.attempt_id}>Attempt {entry.attempt_id.slice(0, 8)}</dd></div>
          <div><dt className="text-brand-text/70">Saved</dt><dd className="mt-1"><time dateTime={entry.saved_at}>{formatJournalDate(entry.saved_at)}</time></dd></div>
        </dl>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href={journalReviewHref(entry, offset)} prefetch={false} className={`${controlStyle} flex-1 border-brand-primary`} aria-label={`Review question ${entry.position} from ${entry.source_exam_name}, attempt ${entry.attempt_id.slice(0, 8)}`}>Review question</Link>
          <button ref={trigger} type="button" className={controlStyle} disabled={busy} aria-expanded={confirming} aria-controls={confirming ? `${id}-confirm` : undefined} onClick={() => setConfirming(true)} aria-label={`Remove question ${entry.position} from journal`}><Trash2 aria-hidden="true" className="size-4" />Remove</button>
        </div>
        {confirming && <RemoveConfirmation id={`${id}-confirm`} pending={removal?.pending === true} disabled={busy} error={removal?.error ?? null} onConfirm={onRemove} onCancel={cancel} />}
      </article>
    </li>
  );
}

function RemoveConfirmation({ id, pending, disabled, error, onConfirm, onCancel }: {
  id: string; pending: boolean; disabled: boolean; error: string | null; onConfirm: () => void; onCancel: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancel.current?.focus(); }, []);
  return (
    <section id={id} aria-label="Confirm removal" className="space-y-3 rounded-xl border border-brand-border bg-brand-surface p-4">
      <p className="font-semibold">Remove this saved question?</p>
      <p className="text-sm text-brand-text/80">Only the journal entry will be removed. Your original exam, answers, and score will stay unchanged.</p>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button ref={cancel} type="button" className={controlStyle} disabled={disabled} onClick={onCancel}>Cancel</button>
        <button type="button" className={`${controlStyle} border-red-300 text-red-800`} disabled={disabled} onClick={onConfirm}>{pending ? "Removing..." : "Remove saved question"}</button>
      </div>
    </section>
  );
}
