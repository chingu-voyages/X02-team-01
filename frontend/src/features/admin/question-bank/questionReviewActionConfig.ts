import type { Action } from "./questionReviewActionPolicy";

export const actions: Record<
  Action,
  {
    label: string;
    busy: string;
    title: string;
    description: string;
    success: string;
  }
> = {
  submit: {
    label: "Submit for Review",
    busy: "Submitting...",
    title: "Submit for review?",
    description:
      "Send this draft to an administrator. Submission does not publish the question.",
    success: "Question submitted for review.",
  },
  start: {
    label: "Start Review",
    busy: "Starting...",
    title: "Start review?",
    description: "Mark this submission as in review.",
    success: "Review started.",
  },
  publish: {
    label: "Approve & Publish",
    busy: "Publishing...",
    title: "Approve and publish question?",
    description:
      "This version will become available for future practice exams, subject to question eligibility. Existing learner attempts keep their original question versions.",
    success: "Question approved and published.",
  },
  changes: {
    label: "Request Changes",
    busy: "Returning...",
    title: "Request changes?",
    description:
      "Return this question to an editable draft with feedback for its author. This version will remain unpublished.",
    success: "Changes requested. The question has returned to draft.",
  },
  reject: {
    label: "Reject",
    busy: "Rejecting...",
    title: "Reject question?",
    description:
      "This version will be retained as inactive and cannot be edited or published through the normal draft workflow. Any earlier active version is preserved.",
    success: "Question rejected and retained as inactive.",
  },
  retire: {
    label: "Retire",
    busy: "Retiring...",
    title: "Retire question?",
    description:
      "Exclude this question from future exams. Previous learner attempts retain their pinned question versions, answers and results.",
    success: "Question retired.",
  },
};

export const primaryButton =
  "inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

export const secondaryButton =
  "inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

export const destructiveButton =
  "inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 shadow-2xs transition-colors hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

