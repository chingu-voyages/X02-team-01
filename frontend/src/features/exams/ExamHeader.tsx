"use client";

import { useEffect, useId, useRef } from "react";
import PageHeader from "@/components/layouts/PageHeader";

interface ExamHeaderProps {
  categoryTitle?: string;
  examLabel?: string;
  questionIndex: number;
  totalQuestions: number;
  submittedCount: number;
}

export default function ExamHeader({
  categoryTitle,
  examLabel = "Practice Exam",
  questionIndex,
  totalQuestions,
  submittedCount,
}: ExamHeaderProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasMountedRef = useRef(false);
  const progressLabelId = useId();

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    headingRef.current?.focus();
  }, [questionIndex]);

  const progressPercent =
    totalQuestions > 0
      ? Math.min(
          100,
          Math.max(0, Math.round((submittedCount / totalQuestions) * 100)),
        )
      : 0;

  const trimmedCategory = categoryTitle?.trim();
  const stepLabel =
    trimmedCategory &&
    trimmedCategory.toLowerCase() !== examLabel.toLowerCase()
      ? `${trimmedCategory} · ${examLabel}`
      : examLabel;

  const title = (
    <>
      <span>Question {questionIndex + 1}</span>{" "}
      <span className="font-medium text-white">
        of {totalQuestions}
      </span>
    </>
  );

  return (
    <div className="my-6 space-y-4">
      <PageHeader
        stepLabel={stepLabel}
        title={title}
        headingRef={headingRef}
      />

      <div className="space-y-2">
        <div
          role="progressbar"
          aria-labelledby={progressLabelId}
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={`${submittedCount} of ${totalQuestions} questions submitted`}
          className="relative h-2.5 w-full rounded-full bg-brand-secondary/55"
        >
          <div
            className="relative h-full rounded-full bg-brand-primary transition-[width] duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          >
            <span
              aria-hidden="true"
              className="absolute right-0 top-1/2 size-4 translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-accent shadow-xs"
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-xs font-medium text-brand-text/70">
          <span id={progressLabelId}>Progress</span>
          <span>{progressPercent}%</span>
        </div>
      </div>
    </div>
  );
}
