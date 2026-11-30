"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bookmark,
  Calendar,
  FileText,
  Trash2,
} from "lucide-react";

import QuestionReviewStatus from "@/features/exam-review/QuestionReviewStatus";
import { formatJournalDate, journalReviewHref } from "@/lib/journal";
import type { SavedQuestion } from "@/types/journal.types";

import RemoveConfirmation from "./RemoveConfirmation";
import {
  primaryControlStyle,
  questionTypeLabel,
  secondaryControlStyle,
} from "@/lib/journal-ui";
import type { RemovalState } from "@/hooks/useAnswerJournal";

interface JournalCardProps {
  entry: SavedQuestion;
  offset: number;
  busy: boolean;
  removal: RemovalState | null;
  onRemove: () => void;
  onCancel: () => void;
}

export default function JournalCard({
  entry,
  offset,
  busy,
  removal,
  onRemove,
  onCancel,
}: JournalCardProps) {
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
      <article
        aria-labelledby={`${id}-title`}
        className="min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs transition-colors hover:border-brand-primary/35"
      >
        {/* Compact Tinted Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/80 bg-brand-surface/55 px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center rounded-md bg-brand-primary px-2 py-0.5 font-bold text-white">
              Q{entry.position}
            </span>
            <span className="font-medium text-brand-text/75">
              of {entry.question_count}
            </span>
            <span aria-hidden="true" className="text-brand-text/35">
              ·
            </span>
            <span className="rounded-md border border-brand-border bg-white px-2 py-0.5 font-medium text-brand-text/80">
              {questionTypeLabel[entry.question_type]}
            </span>
          </div>

          <QuestionReviewStatus status={entry.status} />
        </div>

        {/* Compact Body + Single-Row Metadata */}
        <div className="space-y-2.5 px-4 py-3.5 sm:px-5">
          <h2
            id={`${id}-title`}
            className="text-base font-semibold leading-snug text-brand-text wrap-anywhere"
          >
            {entry.preview}
          </h2>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-brand-text/75">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <FileText
                aria-hidden="true"
                className="size-3.5 shrink-0 text-brand-primary/80"
              />
              <span className="font-semibold text-brand-text wrap-anywhere">
                {entry.source_exam_name}
              </span>
              {entry.certification_name && (
                <span className="rounded bg-brand-surface px-1.5 py-0.5 text-[11px] font-medium text-brand-text/80 wrap-anywhere">
                  {entry.certification_name}
                </span>
              )}
            </span>

            <span
              aria-hidden="true"
              className="hidden text-brand-text/35 sm:inline"
            >
              •
            </span>

            <span className="inline-flex items-center gap-1.5">
              <Calendar
                aria-hidden="true"
                className="size-3.5 shrink-0 text-brand-text/55"
              />
              <span>
                <span>Original attempt</span>
                <span aria-hidden="true">:</span>
              </span>
              <time
                className="font-medium text-brand-text/90"
                dateTime={entry.submitted_at ?? undefined}
              >
                {formatJournalDate(entry.submitted_at)}
              </time>
            </span>

            <span
              aria-hidden="true"
              className="hidden text-brand-text/35 sm:inline"
            >
              •
            </span>

            <span className="inline-flex items-center gap-1.5">
              <Bookmark
                aria-hidden="true"
                className="size-3.5 shrink-0 text-brand-text/55"
              />
              <span>
                <span>Saved</span>
                <span aria-hidden="true">:</span>
              </span>
              <time
                className="font-medium text-brand-text/90"
                dateTime={entry.saved_at}
              >
                {formatJournalDate(entry.saved_at)}
              </time>
            </span>
          </div>
        </div>

        {/* Slim Action Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-brand-border/70 bg-brand-surface/30 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-end sm:px-5">
          <button
            ref={trigger}
            type="button"
            className={`${secondaryControlStyle} w-full hover:border-rose-200 hover:bg-rose-50/70 hover:text-rose-700 sm:w-auto`}
            disabled={busy}
            aria-expanded={confirming}
            aria-controls={confirming ? `${id}-confirm` : undefined}
            onClick={() => setConfirming(true)}
            aria-label={`Remove question ${entry.position} from journal`}
          >
            <Trash2 aria-hidden="true" className="size-4" />
            Remove
          </button>

          <Link
            href={journalReviewHref(entry, offset)}
            prefetch={false}
            className={`${primaryControlStyle} w-full sm:w-auto`}
            aria-label={`Review question ${entry.position} from ${entry.source_exam_name}, completed ${formatJournalDate(entry.submitted_at)}`}
          >
            Review question
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </Link>
        </div>

        {confirming && (
          <div className="border-t border-brand-border bg-brand-surface/70 p-4 sm:px-5">
            <RemoveConfirmation
              id={`${id}-confirm`}
              pending={removal?.pending === true}
              disabled={busy}
              error={removal?.error ?? null}
              onConfirm={onRemove}
              onCancel={cancel}
            />
          </div>
        )}
      </article>
    </li>
  );
}
