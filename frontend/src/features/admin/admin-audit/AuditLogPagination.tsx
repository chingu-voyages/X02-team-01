import { auditPageSize } from "@/lib/admin-audit-log-api";
import type { AuditLogPage } from "@/types/admin-audit-log.types";

type Props = {
  page: AuditLogPage;
  onGoToOffset: (offset: number) => void;
};

export default function AuditLogPagination({ page, onGoToOffset }: Props) {
  if (page.total === 0) return null;
  const start = page.offset + 1;
  const end = page.offset + page.items.length;
  const currentPage = Math.floor(page.offset / auditPageSize) + 1;
  const totalPages = Math.max(1, Math.ceil(page.total / auditPageSize));

  return (
    <nav aria-label="Audit log pages" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm shadow-2xs">
      <p className="text-brand-text/80">
        <span className="font-semibold text-brand-text">{start}–{end}</span> of {page.total} events · Page {currentPage} of {totalPages}
      </p>
      <div className="flex gap-2">
        <button type="button" disabled={page.offset === 0}
          onClick={() => onGoToOffset(Math.max(0, page.offset - auditPageSize))}
          className="min-h-11 rounded-xl border border-brand-border px-4 py-2 font-semibold text-brand-primary hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">
          Previous
        </button>
        <button type="button" disabled={!page.has_more}
          onClick={() => onGoToOffset(page.offset + auditPageSize)}
          className="min-h-11 rounded-xl border border-brand-border px-4 py-2 font-semibold text-brand-primary hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">
          Next
        </button>
      </div>
    </nav>
  );
}
