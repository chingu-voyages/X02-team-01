import type { AppliedAuditFilters } from "@/types/admin-audit-log.types";

type Props = {
  loading: boolean;
  error: string | null;
  forbidden: boolean;
  empty: boolean;
  applied: AppliedAuditFilters;
  retry: () => void;
};

export default function AuditLogStates({ loading, error, forbidden, empty, applied, retry }: Props) {
  if (loading) {
    return <p role="status" className="rounded-2xl border border-brand-border bg-white p-6 text-sm text-brand-text/80 shadow-2xs">Loading audit history…</p>;
  }
  if (forbidden) {
    return <div role="alert" className="rounded-2xl border border-brand-border bg-white p-6 text-brand-text">
      <h2 className="font-bold">Administrator access required</h2>
      <p className="mt-2 text-sm text-brand-text/80">Only administrators can view audit history.</p>
    </div>;
  }
  if (error) {
    return <div role="alert" className="space-y-3 rounded-2xl border border-red-200 bg-white p-6">
      <h2 className="font-bold text-brand-text">Audit history unavailable</h2>
      <p className="text-sm text-brand-text/80">{error}</p>
      <button type="button" onClick={retry} className="min-h-11 rounded-xl bg-brand-primary px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">Try again</button>
    </div>;
  }
  if (!empty) return null;
  const filtered = Object.values(applied).some(Boolean);
  return <div role="status" className="space-y-2 rounded-2xl border border-brand-border bg-white p-6 shadow-2xs">
    <h2 className="font-bold text-brand-text">{filtered ? "No matching activity" : "No audit activity yet"}</h2>
    <p className="text-sm text-brand-text/80">{filtered ? "Try changing or clearing the filters." : "Administrator activity will appear here as it is recorded."}</p>
  </div>;
}
