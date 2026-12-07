"use client";

import { useId, useState, type FormEvent } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { actionLabels } from "./audit-log-format";
import { auditPrimary, auditSecondary } from "./audit-log-ui";
import {
  auditActions,
  type AuditLogFiltersValue,
} from "@/types/admin-audit-log.types";

type Props = {
  draft: AuditLogFiltersValue;
  error: string | null;
  onChange: <K extends keyof AuditLogFiltersValue>(
    key: K,
    value: AuditLogFiltersValue[K],
  ) => void;
  onApply: () => void;
  onClear: () => void;
};

const fieldClass =
  "min-h-11 w-full min-w-0 rounded-xl border border-brand-border bg-brand-surface/40 px-3 text-base text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:text-sm";
const labelClass =
  "flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-brand-text";

/** Draft filters are submitted together; editing a field does not trigger requests. */
export default function AuditLogFilters({
  draft,
  error,
  onChange,
  onApply,
  onClear,
}: Props) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersPanelId = useId();

  const activeFiltersCount = [
    draft.date_from,
    draft.date_to,
    draft.outcome,
    draft.action,
    draft.actor_id || draft.actor_search.trim(),
  ].filter(Boolean).length;

  const isExpanded = filtersOpen || Boolean(error);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply();
    setFiltersOpen(false);
  }

  return (
    <form
      aria-label="Audit log filters"
      onSubmit={submit}
      className="space-y-4 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-5"
    >
      {/* Mobile disclosure toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:hidden">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={filtersPanelId}
          onClick={() => setFiltersOpen((prev) => !prev)}
          className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
        >
          <SlidersHorizontal
            aria-hidden="true"
            className="size-4 shrink-0 text-brand-primary"
          />
          <span>
            Filters
            {activeFiltersCount > 0 ? ` (${activeFiltersCount} active)` : ""}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`size-4 shrink-0 text-brand-text/70 transition-transform ${
              isExpanded ? "rotate-180" : ""
            }`}
          />
        </button>

        {activeFiltersCount > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="min-h-10 rounded-xl border border-brand-border px-3 py-2 text-xs font-semibold text-brand-text hover:bg-brand-surface"
          >
            Clear
          </button>
        )}
      </div>

      {/* Desktop header */}
      <div className="hidden flex-wrap items-center justify-between gap-2 sm:flex">
        <div className="flex items-center gap-2">
          <h2 className="font-bold text-brand-text">Filter activity</h2>
          {activeFiltersCount > 0 && (
            <span className="inline-flex items-center rounded-full bg-brand-surface px-2.5 py-0.5 text-xs font-bold text-brand-primary">
              {activeFiltersCount} active
            </span>
          )}
        </div>
        <p className="text-xs text-brand-text/70">Dates use UTC</p>
      </div>

      {/* Collapsible filter fields & actions */}
      <div
        id={filtersPanelId}
        className={`${isExpanded ? "space-y-4" : "hidden sm:block sm:space-y-4"}`}
      >
        <p className="text-xs text-brand-text/70 sm:hidden">Dates use UTC</p>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className={labelClass}>
            From date
            <input
              className={fieldClass}
              type="date"
              value={draft.date_from}
              max={draft.date_to || undefined}
              onChange={(event) => onChange("date_from", event.target.value)}
            />
          </label>
          <label className={labelClass}>
            To date
            <input
              className={fieldClass}
              type="date"
              value={draft.date_to}
              min={draft.date_from || undefined}
              onChange={(event) => onChange("date_to", event.target.value)}
            />
          </label>
          <label className={labelClass}>
            Outcome
            <select
              className={fieldClass}
              value={draft.outcome}
              onChange={(event) =>
                onChange(
                  "outcome",
                  event.target.value as AuditLogFiltersValue["outcome"],
                )
              }
            >
              <option value="">All outcomes</option>
              <option value="success">Successful</option>
              <option value="failure">Failed</option>
            </select>
          </label>
          <label className={labelClass}>
            Action
            <select
              className={fieldClass}
              value={draft.action}
              onChange={(event) =>
                onChange(
                  "action",
                  event.target.value as AuditLogFiltersValue["action"],
                )
              }
            >
              <option value="">All actions</option>
              {auditActions.map((action) => (
                <option key={action} value={action}>
                  {actionLabels[action]}
                </option>
              ))}
            </select>
          </label>
          <div className="min-w-0 sm:col-span-2">
            <label
              htmlFor="audit-actor-id"
              className="mb-1.5 block text-sm font-semibold text-brand-text"
            >
              User
            </label>
            <input
              id="audit-actor-id"
              className={fieldClass}
              type="search"
              spellCheck={false}
              autoComplete="off"
              maxLength={255}
              placeholder="Search by name or email"
              aria-describedby="audit-actor-hint"
              value={draft.actor_id || draft.actor_search}
              onChange={(event) => onChange("actor_search", event.target.value)}
            />
            <p id="audit-actor-hint" className="mt-1.5 text-xs text-brand-text/70">
              {draft.actor_id
                ? "User selected. Edit this field to search for another person."
                : "Search by name or email, or paste a full user ID. You can also select a user from the activity history."}
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button type="submit" className={auditPrimary}>
            Apply filters
          </button>
          <button type="button" onClick={onClear} className={auditSecondary}>
            Clear filters
          </button>
        </div>
      </div>
    </form>
  );
}