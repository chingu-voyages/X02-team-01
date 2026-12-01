import type { ManualResponseType } from "@/types/exam-api.types";

export const primaryControlStyle =
  "inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl bg-brand-primary px-4 py-2 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-not-allowed disabled:opacity-60";

export const secondaryControlStyle =
  "inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-semibold text-brand-primary transition-colors hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary disabled:cursor-not-allowed disabled:opacity-50";

export const responseTypeLabel: Record<ManualResponseType, string> = {
  short_answer: "Short answer",
  essay: "Essay",
};