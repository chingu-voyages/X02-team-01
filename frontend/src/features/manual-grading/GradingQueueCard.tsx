import Link from "next/link";
import { ArrowUpRight, Award, BookOpen, CalendarDays, User } from "lucide-react";

import type { ManualGradeQueueResponse } from "@/types/exam-api.types";

import {
  primaryControlStyle,
  responseTypeLabel,
} from "@/lib/manual-grading-ui";

import GradingQueueAiStatus from "./GradingQueueAiStatus";
import { queueSubmittedDate } from "./grading-queue-presentation";

type QueueItem = ManualGradeQueueResponse["items"][number];

interface GradingQueueCardProps {
  item: QueueItem;
  canSeeAiScore?: boolean;
}

export default function GradingQueueCard({
  item,
  canSeeAiScore = false,
}: GradingQueueCardProps) {
  const learnerLabel = item.learner_name ?? item.learner_email ?? "Learner";
  const examName = item.exam_name?.trim() || "Exam name unavailable";
  const submittedDate = queueSubmittedDate(item.submitted_at);

  return (
    <li className="min-w-0">
      <article className="min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs transition-colors hover:border-brand-primary/35">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/80 bg-brand-surface/55 px-4 py-2.5 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
            <span className="rounded-md border border-brand-border bg-white px-2 py-0.5 font-semibold text-brand-primary">
              {responseTypeLabel[item.response_type]}
            </span>
            <span aria-hidden="true" className="text-brand-text/35">
              ·
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-brand-text">
              <User
                aria-hidden="true"
                className="size-3.5 shrink-0 text-brand-text/55"
              />
              <span className="min-w-0 wrap-anywhere">{learnerLabel}</span>
            </span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-brand-surface px-2.5 py-0.5 text-xs font-semibold text-brand-text/80">
            <Award
              aria-hidden="true"
              className="size-3.5 shrink-0 text-brand-primary"
            />
            {item.max_points} {item.max_points === 1 ? "point" : "points"}
          </span>
        </div>

        <div className="min-w-0 space-y-4 px-4 py-4 sm:px-5">
          <p className="min-w-0 text-sm font-medium leading-relaxed text-brand-text wrap-anywhere">
            {item.question_text?.trim() || item.question_preview}
          </p>
          <div className="flex min-w-0 flex-col gap-2 text-xs text-brand-text/75 sm:flex-row sm:flex-wrap sm:gap-x-4">
            <span className="inline-flex min-w-0 items-start gap-1.5">
              <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-primary" />
              <span className="min-w-0 wrap-anywhere">
                {examName}{item.certification_name?.trim() ? ` · ${item.certification_name}` : ""}
              </span>
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-brand-primary" />
              {submittedDate ? (
                <time dateTime={item.submitted_at ?? undefined}>Submitted {submittedDate}</time>
              ) : (
                <span>Submission date unavailable</span>
              )}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <GradingQueueAiStatus item={item} canSeeAiScore={canSeeAiScore} />
            <Link
              href={`/admin/manual-grading/${item.attempt_id}/${item.question_version_id}`}
              className={`${primaryControlStyle} min-h-11 w-full shrink-0 sm:w-auto`}
            >
              Review response
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </article>
    </li>
  );
}
