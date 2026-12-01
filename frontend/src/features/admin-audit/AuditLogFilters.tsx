"use client";

import type { FormEvent } from "react";
import { actionLabels } from "./audit-log-format";
import { auditActions, type AuditLogFiltersValue } from "@/types/admin-audit-log.types";

type Props = {
  draft: AuditLogFiltersValue;
  error: string | null;
  onChange: <K extends keyof AuditLogFiltersValue>(key: K, value: AuditLogFiltersValue[K]) => void;
  onApply: () => void;
  onClear: () => void;
};

const fieldClass = "min-h-11 w-full min-w-0 rounded-xl border border-brand-border bg-brand-surface/40 px-3 text-sm text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary";
const labelClass = "flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-brand-text";

/** Draft filters are submitted together; editing a field does not trigger requests. */
export default function AuditLogFilters({ draft, error, onChange, onApply, onClear }: Props) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply();
  }

  return (
    <form aria-label="Audit log filters" onSubmit={submit} className="space-y-4 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-brand-text">Filter activity</h2>
        <p className="text-xs text-brand-text/70">Dates use UTC</p>
      </div>

      <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className={labelClass}>
          From date
          <input className={fieldClass} type="date" value={draft.date_from} max={draft.date_to || undefined}
            onChange={(event) => onChange("date_from", event.target.value)} />
        </label>
        <label className={labelClass}>
          To date
          <input className={fieldClass} type="date" value={draft.date_to} min={draft.date_from || undefined}
            onChange={(event) => onChange("date_to", event.target.value)} />
        </label>
        <label className={labelClass}>
          Outcome
          <select className={fieldClass} value={draft.outcome}
            onChange={(event) => onChange("outcome", event.target.value as AuditLogFiltersValue["outcome"])}>
            <option value="">All outcomes</option>
            <option value="success">Successful</option>
            <option value="failure">Failed</option>
          </select>
        </label>
        <label className={labelClass}>
          Action
          <select className={fieldClass} value={draft.action}
            onChange={(event) => onChange("action", event.target.value as AuditLogFiltersValue["action"])}>
            <option value="">All actions</option>
            {auditActions.map((action) => (
              <option key={action} value={action}>{actionLabels[action]}</option>
            ))}
          </select>
        </label>
        <div className="min-w-0 sm:col-span-2">
          <label htmlFor="audit-actor-id" className="mb-1.5 block text-sm font-semibold text-brand-text">
            Actor ID
          </label>
          <input id="audit-actor-id" className={fieldClass} type="text" spellCheck={false} autoComplete="off"
            placeholder="Full actor UUID" aria-describedby="audit-actor-hint"
            value={draft.actor_id} onChange={(event) => onChange("actor_id", event.target.value)} />
          <p id="audit-actor-hint" className="mt-1.5 text-xs text-brand-text/70">
            Optional. Select “Filter by this actor” on a record, or enter the full ID of an administrator or contributor.
          </p>
        </div>
      </div>

      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="min-h-11 rounded-xl bg-brand-primary px-5 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary hover:bg-brand-primary-dark">
          Apply filters
        </button>
        <button type="button" onClick={onClear} className="min-h-11 rounded-xl border border-brand-border bg-white px-5 py-2 text-sm font-semibold text-brand-primary hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">
          Clear filters
        </button>
      </div>
    </form>
  );
}
