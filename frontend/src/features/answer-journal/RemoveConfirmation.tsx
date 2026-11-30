"use client";

import { useEffect, useRef } from "react";

import { secondaryControlStyle } from "../../lib/journal-ui";

interface RemoveConfirmationProps {
  id: string;
  pending: boolean;
  disabled: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function RemoveConfirmation({
  id,
  pending,
  disabled,
  error,
  onConfirm,
  onCancel,
}: RemoveConfirmationProps) {
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancel.current?.focus();
  }, []);

  return (
    <section
      id={id}
      aria-label="Confirm removal"
      className="space-y-3 rounded-xl border border-brand-border bg-white p-3.5 shadow-2xs"
    >
      <div>
        <p className="text-sm font-bold text-brand-text">
          Remove this saved question?
        </p>
        <p className="mt-0.5 text-xs text-brand-text/75 sm:text-sm">
          Only the journal entry will be removed. Your original exam, answers,
          and score will stay unchanged.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-red-800 sm:text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          ref={cancel}
          type="button"
          className={secondaryControlStyle}
          disabled={disabled}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className={`${secondaryControlStyle} border-rose-300 bg-rose-50/60 text-rose-800 hover:bg-rose-100/70`}
          disabled={disabled}
          onClick={onConfirm}
        >
          {pending ? "Removing..." : "Remove saved question"}
        </button>
      </div>
    </section>
  );
}
