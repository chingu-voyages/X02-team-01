import Link from "next/link";
import { Bookmark, ChevronLeft, ChevronRight } from "lucide-react";

import { journalPageSize } from "@/lib/journal";

import { primaryControlStyle, secondaryControlStyle } from "@/lib/journal-ui";

export function JournalErrorState({
  message,
  retryable,
  onRetry,
}: {
  message: string;
  retryable: boolean;
  onRetry: () => void;
}) {
  return (
    <section className="space-y-4 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
      <p role="alert" className="text-sm text-red-800">
        {message}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        {retryable && (
          <button
            type="button"
            className={secondaryControlStyle}
            onClick={onRetry}
          >
            Retry loading journal
          </button>
        )}
        <Link
          href="/history"
          prefetch={false}
          className={secondaryControlStyle}
        >
          Go to exam history
        </Link>
      </div>
    </section>
  );
}

export function JournalEmptyState() {
  return (
    <section
      aria-labelledby="journal-empty-title"
      className="flex flex-col items-start gap-3.5 rounded-2xl border border-brand-border bg-white p-6 shadow-2xs sm:p-8"
    >
      <div className="flex size-11 items-center justify-center rounded-xl bg-brand-surface text-brand-primary">
        <Bookmark className="size-5" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h2
          id="journal-empty-title"
          className="text-lg font-bold text-brand-text sm:text-xl"
        >
          No saved questions yet
        </h2>
        <p className="max-w-xl text-sm text-brand-text/80">
          Open a completed exam in My History, review a question, and choose
          Save question. It will be here the next time you sign in.
        </p>
      </div>
      <Link
        href="/history"
        prefetch={false}
        className={`${primaryControlStyle} w-full sm:w-auto`}
      >
        Review completed exams
      </Link>
    </section>
  );
}

export function JournalPagination({
  offset,
  itemCount,
  total,
  busy,
  onPageChange,
}: {
  offset: number;
  itemCount: number;
  total: number;
  busy: boolean;
  onPageChange: (nextOffset: number) => void;
}) {
  return (
    <nav
      aria-label="Journal pages"
      className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pt-1"
    >
      <button
        type="button"
        disabled={offset === 0 || busy}
        className={`${secondaryControlStyle} justify-self-start`}
        onClick={() => onPageChange(Math.max(0, offset - journalPageSize))}
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Previous page
      </button>
      <span className="text-center text-xs font-medium text-brand-text/75 sm:text-sm">
        Page {Math.floor(offset / journalPageSize) + 1} of{" "}
        {Math.max(1, Math.ceil(total / journalPageSize))}
      </span>
      <button
        type="button"
        disabled={offset + itemCount >= total || busy}
        className={`${secondaryControlStyle} justify-self-end`}
        onClick={() => onPageChange(offset + journalPageSize)}
      >
        Next page
        <ChevronRight aria-hidden="true" className="size-4" />
      </button>
    </nav>
  );
}
