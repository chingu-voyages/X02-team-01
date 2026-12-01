"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";

import type {
  AdminCertificationCreateRequest,
  AdminFeedbackMode,
} from "@/features/admin/catalog/types/admin-catalog-api.types";

interface CreateCertificationFormProps {
  saving: boolean;
  disabled?: boolean;
  onValidationError: (message: string) => void;
  onSubmit: (payload: AdminCertificationCreateRequest) => Promise<void>;
  onCancel: () => void;
}

export default function CreateCertificationForm({
  saving,
  disabled = false,
  onValidationError,
  onSubmit,
  onCancel,
}: CreateCertificationFormProps) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [threshold, setThreshold] = useState("70");
  const [feedbackMode, setFeedbackMode] =
    useState<AdminFeedbackMode>("immediate");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || disabled) return;

    const parsedThreshold = Number(threshold);
    if (
      !name.trim() ||
      !code.trim() ||
      !Number.isInteger(parsedThreshold) ||
      parsedThreshold < 0 ||
      parsedThreshold > 100
    ) {
      onValidationError(
        "Enter a certification name, code, and passing threshold from 0–100.",
      );
      return;
    }

    await onSubmit({
      name: name.trim(),
      code: code.trim(),
      passing_threshold_pct: parsedThreshold,
      feedback_mode: feedbackMode,
    });
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6"
    >
      <div className="border-b border-brand-border pb-4">
        <h2 className="text-lg font-bold text-brand-text">New Certification</h2>
        <p className="mt-1 text-xs text-brand-text/65 sm:text-sm">
          New certifications are created unpublished until you are ready to make
          them available.
        </p>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
          <span>Name *</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={saving || disabled}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
            placeholder="Professional Scrum Master I"
          />
        </label>

        <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
          <span>Code *</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            disabled={saving || disabled}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
            placeholder="PSM-I"
          />
        </label>

        <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
          <span>Passing Threshold *</span>
          <input
            type="number"
            min="0"
            max="100"
            value={threshold}
            onChange={(event) => setThreshold(event.target.value)}
            disabled={saving || disabled}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
          />
        </label>

        <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
          <span>Feedback Mode</span>
          <select
            value={feedbackMode}
            onChange={(event) =>
              setFeedbackMode(event.target.value as AdminFeedbackMode)
            }
            disabled={saving || disabled}
            className="mt-1.5 min-h-11 w-full cursor-pointer rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
          >
            <option value="immediate">Immediate</option>
            <option value="deferred">Deferred</option>
          </select>
        </label>
      </div>

      <div className="mt-5 flex flex-col-reverse gap-2.5 border-t border-brand-border pt-4 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving || disabled}
          className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={saving || disabled}
          className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 py-2 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          )}
          <span>{saving ? "Creating..." : "Create Certification"}</span>
        </button>
      </div>
    </form>
  );
}
