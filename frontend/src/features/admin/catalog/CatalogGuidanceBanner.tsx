"use client";

import Link from "next/link";
import { ArrowRight, ClipboardList } from "lucide-react";

export default function CatalogGuidanceBanner() {
  return (
    <section
      aria-labelledby="practice-exam-availability-heading"
      className="flex flex-col gap-4 rounded-2xl border border-brand-secondary bg-[linear-gradient(180deg,#ffd7ae_0%,#ffe7d0_48%,#fff1e3_100%)] p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <h2
          id="practice-exam-availability-heading"
          className="flex items-center gap-2 text-sm font-bold text-brand-text"
        >
          <span className="inline-flex size-7 items-center justify-center rounded-lg bg-white text-brand-primary shadow-2xs">
            <ClipboardList aria-hidden="true" className="size-4 shrink-0" />
          </span>
          <span>Practice exam availability</span>
        </h2>

        <p className="mt-2 text-sm leading-6 text-brand-text/80">
          Publishing certifications, categories and questions does not
          automatically publish a practice exam. Create and publish a configured
          exam in Manage Exams after enough eligible questions are available.
        </p>
      </div>

      <Link
        href="/admin/practice-exams"
        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-brand-primary bg-white px-5 py-2.5 text-sm font-semibold text-brand-primary shadow-2xs transition-colors hover:bg-brand-primary hover:text-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none"
      >
        <span>Open Manage Exams</span>
        <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  );
}
