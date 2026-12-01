import Link from "next/link";
import { ArrowUpRight, Award, User } from "lucide-react";

import type { ManualGradeQueueResponse } from "@/types/exam-api.types";

import {
  primaryControlStyle,
  responseTypeLabel,
} from "@/features/admin/manual-grading/utils/manual-grading-ui";

type QueueItem = ManualGradeQueueResponse["items"][number];

interface GradingQueueCardProps {
  item: QueueItem;
}

export default function GradingQueueCard({ item }: GradingQueueCardProps) {
  const learnerLabel = item.learner_name ?? item.learner_email ?? "Learner";

  return (
    <li className="min-w-0">
      <article className="min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs transition-colors hover:border-brand-primary/35">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/80 bg-brand-surface/55 px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-md border border-brand-border bg-white px-2 py-0.5 font-semibold text-brand-primary">
              {responseTypeLabel[item.response_type]}
            </span>
            <span aria-hidden="true" className="text-brand-text/35">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-brand-text">
              <User
                aria-hidden="true"
                className="size-3.5 shrink-0 text-brand-text/55"
              />
              <span>{learnerLabel}</span>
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

        <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5">
          <p className="min-w-0 text-sm leading-relaxed text-brand-text/85 wrap-anywhere">
            {item.question_preview}
          </p>

          <Link
            href={`/admin/manual-grading/${item.attempt_id}/${item.question_version_id}`}
            className={`${primaryControlStyle} w-full shrink-0 sm:w-auto`}
          >
            Review response
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </article>
    </li>
  );
}
