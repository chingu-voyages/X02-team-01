"use client";

import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";

import type {
  QuestionImportCommitResponse,
  QuestionImportPublishResponse,
} from "@/features/admin/question-import/types/question-import-api.types";

interface ImportCompleteStepProps {
  commitResult: QuestionImportCommitResponse;
  publishResult: QuestionImportPublishResponse | null;
  role: string | null;
  busy: boolean;
  onOpenPublishConfirmation: () => void;
  onReset: () => void;
}

export default function ImportCompleteStep({
  commitResult,
  publishResult,
  role,
  busy,
  onOpenPublishConfirmation,
  onReset,
}: ImportCompleteStepProps) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-2xs sm:p-8">
      <span className="mx-auto inline-flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
        <CheckCircle2 aria-hidden="true" className="size-8" />
      </span>

      <h2 className="mt-4 text-xl font-bold text-brand-text">
        Import complete
      </h2>

      <p className="mt-2 text-sm text-brand-text/75">
        {commitResult.created_count} question
        {commitResult.created_count === 1 ? "" : "s"} are now visible in the
        Question Bank as pending Drafts.
      </p>

      {role === "administrator" ? (
        publishResult?.all_published ? (
          <div
            role="status"
            className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/75 p-4 text-left"
          >
            <h3 className="font-bold text-emerald-950">Publication complete</h3>

            <p className="mt-1 text-sm text-emerald-900">
              {publishResult.published_count} question
              {publishResult.published_count === 1 ? "" : "s"}{" "}
              {publishResult.published_count === 1 ? "was" : "were"} newly
              approved and published.
            </p>

            {publishResult.already_published_count > 0 && (
              <p className="mt-1 text-sm text-emerald-900">
                {publishResult.already_published_count} question
                {publishResult.already_published_count === 1 ? "" : "s"}{" "}
                {publishResult.already_published_count === 1 ? "was" : "were"}{" "}
                already published.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-6 rounded-xl border border-brand-secondary bg-brand-surface p-5 text-left">
            <h3 className="font-bold text-brand-text">Administrator review</h3>

            <p className="mt-1 text-sm text-brand-text/80">
              Approve and publish every eligible question created by this import
              in one atomic action.
            </p>

            <p className="mt-2 text-xs text-brand-primary">
              Certification and category publication remain separate.
            </p>

            <button
              type="button"
              onClick={onOpenPublishConfirmation}
              disabled={busy}
              className="mt-4 inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:opacity-50"
            >
              {busy && (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              )}
              <span>Approve & Publish All {commitResult.created_count}</span>
            </button>
          </div>
        )
      ) : (
        <div className="mt-6 rounded-xl border border-brand-secondary bg-brand-surface p-4 text-sm text-brand-text">
          This import created drafts. Open the Question Bank to submit any
          remaining drafts for administrator review.
        </div>
      )}

      <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <Link
          href="/admin/questions"
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-primary-dark"
        >
          View Question Bank
        </Link>

        <button
          type="button"
          onClick={onReset}
          disabled={busy}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-6 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-50"
        >
          Import Another File
        </button>
      </div>
    </div>
  );
}
