"use client";

import PageHeader from "@/components/layouts/PageHeader";
import { useDemoSession } from "@/features/auth/AuthProvider";
import { useAdminAuditLog } from "@/hooks/useAdminAuditLog";
import AuditLogFilters from "./AuditLogFilters";
import AuditLogMobileCards from "./AuditLogMobileCards";
import AuditLogPagination from "./AuditLogPagination";
import AuditLogStates from "./AuditLogStates";
import AuditLogTable from "./AuditLogTable";

export default function AuditLogScreen() {
  const { token, role, ready, handleError } = useDemoSession();
  if (!ready || !token) {
    return <p role="status" className="p-5 text-sm text-brand-text/75">Checking session…</p>;
  }
  // Server routes independently enforce Administrator permissions.
  if (role !== "administrator") {
    return <section className="mx-auto max-w-5xl space-y-4 p-2">
      <PageHeader title="Audit Log" subtitle="Administrator activity history" />
      <p role="alert" className="rounded-2xl border border-brand-border bg-white p-5 text-brand-text">Administrator access is required to view audit history.</p>
    </section>;
  }
  return <AuditLogWorkspace key={token} token={token} onUnauthorized={handleError} />;
}

function AuditLogWorkspace({ token, onUnauthorized }: {
  token: string;
  onUnauthorized: (error: unknown) => void;
}) {
  const {
    draft, applied, validationError, updateDraft, applyFilters, clearFilters,
    refresh, setPageOffset, page, loading, error, forbidden,
  } = useAdminAuditLog(token, onUnauthorized);

  return (
    <section className="mx-auto w-full min-w-0 max-w-6xl space-y-5 text-brand-text sm:space-y-6">
      <PageHeader
        stepLabel="Admin Console · Reporting"
        title="Audit Log"
        subtitle="Review administrator actions, investigate failures, and track question publishing decisions."
        note="Records are read-only and displayed newest first. All dates use UTC."
        action={<button type="button" disabled={loading} onClick={refresh}
          className="min-h-11 w-full rounded-xl border border-brand-border bg-white px-5 py-2 text-sm font-semibold text-brand-primary shadow-2xs hover:bg-brand-surface disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary md:w-auto">
          Refresh activity
        </button>}
      />

      <AuditLogFilters draft={draft} error={validationError} onChange={updateDraft}
        onApply={applyFilters} onClear={clearFilters} />

      <div id="audit-results" className="min-w-0 space-y-3" aria-busy={loading}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-base font-bold text-brand-text sm:text-lg">Activity history</h2>
          {page && <p role="status" className="text-xs text-brand-text/75">{page.total} event{page.total === 1 ? "" : "s"} found</p>}
        </div>
        <AuditLogStates loading={loading} error={error} forbidden={forbidden}
          empty={Boolean(page && page.items.length === 0)} applied={applied} retry={refresh} />
        {!loading && page && page.items.length > 0 && (
          <>
            <AuditLogTable events={page.items} />
            <AuditLogMobileCards events={page.items} />
            <AuditLogPagination page={page} onGoToOffset={setPageOffset} />
          </>
        )}
      </div>
      <p className="text-xs leading-relaxed text-brand-text/65">
        Actor and item names are not provided by the current audit API. Select “Show ID” on a record to reveal the full identifier when investigating an action. No question text, answers, or private notes appear in the log.
      </p>
    </section>
  );
}
