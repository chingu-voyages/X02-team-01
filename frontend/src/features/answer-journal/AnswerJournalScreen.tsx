"use client";

import { parseJournalOffset } from "@/lib/journal";

import JournalCard from "./JournalCard";
import {
  JournalEmptyState,
  JournalErrorState,
  JournalPagination,
} from "./JournalStates";
import { useAnswerJournal } from "@/hooks/useAnswerJournal";
import PageHeader from "@/components/layouts/PageHeader";
import { RefreshCw } from "lucide-react";

interface Props {
  accessToken: string;
  initialOffset?: number;
}

export default function AnswerJournalScreen({
  accessToken,
  initialOffset = 0,
}: Props) {
  const offset = parseJournalOffset(String(initialOffset));
  return (
    <ScopedAnswerJournalScreen
      key={JSON.stringify([accessToken, offset])}
      accessToken={accessToken}
      initialOffset={offset}
    />
  );
}

function ScopedAnswerJournalScreen({ accessToken, initialOffset = 0 }: Props) {
  const {
    result,
    removal,
    notice,
    busy,
    headingRef,
    refresh,
    remove,
    clearRemoval,
  } = useAnswerJournal(accessToken, initialOffset);

  return (
    <div className="min-w-0">
      <PageHeader
        headingRef={headingRef}
        title="Answer Journal"
        subtitle="Review every question you have answered across practice exams, inspect rationales, and revisit missed items."
        primaryAction={{
          label: "Refresh journal",
          onClick: () => refresh(),
          disabled:
            !result || busy || (result.kind === "error" && !result.retryable),
          icon: (
            <RefreshCw
              aria-hidden="true"
              className={`size-4 ${busy ? "animate-spin" : ""}`}
            />
          ),
        }}
      />

      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={
          notice
            ? "mt-6 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-medium text-brand-text/85"
            : "sr-only"
        }
      >
        {notice}
      </p>

      <div className="mt-7 space-y-4">
        {!result ? (
          <p
            role="status"
            className="rounded-2xl border border-brand-border bg-white p-5 text-sm text-brand-text/80 shadow-2xs"
          >
            Loading your saved questions...
          </p>
        ) : result.kind === "error" ? (
          <JournalErrorState
            message={result.message}
            retryable={result.retryable}
            onRetry={() => refresh()}
          />
        ) : result.page.total === 0 ? (
          <JournalEmptyState />
        ) : (
          <>
            <div className="flex items-center justify-between px-0.5">
              <p
                aria-live="polite"
                className="text-xs font-semibold text-brand-text/75 sm:text-sm"
              >
                Showing {result.page.offset + 1}–
                {result.page.offset + result.page.items.length} of{" "}
                {result.page.total} saved{" "}
                {result.page.total === 1 ? "question" : "questions"} · Newest
                saved first
              </p>
            </div>

            <ul aria-label="Saved questions" className="space-y-3">
              {result.page.items.map((entry) => (
                <JournalCard
                  key={entry.id}
                  entry={entry}
                  offset={result.page.offset}
                  busy={busy}
                  removal={removal?.id === entry.id ? removal : null}
                  onRemove={() => void remove(entry)}
                  onCancel={clearRemoval}
                />
              ))}
            </ul>

            <JournalPagination
              offset={result.page.offset}
              itemCount={result.page.items.length}
              total={result.page.total}
              busy={busy}
              onPageChange={(nextOffset) => {
                refresh(nextOffset);
                headingRef.current?.focus();
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
