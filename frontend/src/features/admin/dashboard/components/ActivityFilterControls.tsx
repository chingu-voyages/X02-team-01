import { BookOpen, Calendar, ChevronDown } from "lucide-react";
import type { AttemptByExam, DashboardPeriod } from "@/features/admin/shared/api/admin-dashboard-api";

export const periodOptions: { value: DashboardPeriod; label: string }[] = [
  { value: "7", label: "Last 7 days (UTC)" },
  { value: "30", label: "Last 30 days (UTC)" },
  { value: "90", label: "Last 90 days (UTC)" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom dates" },
];

interface ActivityFilterControlsProps {
  period: DashboardPeriod;
  fromDate: string;
  toDate: string;
  examFilter: string;
  exams: readonly AttemptByExam[];
  dateRangeLabel: string;
  filtersIncomplete: boolean;
  onPeriodChange: (period: DashboardPeriod) => void;
  onFromDateChange: (date: string) => void;
  onToDateChange: (date: string) => void;
  onExamFilterChange: (examId: string) => void;
}

export default function ActivityFilterControls({
  period,
  fromDate,
  toDate,
  examFilter,
  exams,
  dateRangeLabel,
  filtersIncomplete,
  onPeriodChange,
  onFromDateChange,
  onToDateChange,
  onExamFilterChange,
}: ActivityFilterControlsProps) {
  const selectableExams = exams.filter(
    (row): row is AttemptByExam & { exam_id: string } => Boolean(row.exam_id),
  );

  return (
    <form
      aria-label="Dashboard filters"
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start"
    >
      {/* Reporting period pill */}
      <div className="space-y-1">
        <label
          htmlFor="dashboard-period-select"
          className="block text-xs font-semibold text-brand-text/75"
        >
          Reporting period
        </label>
        <div className="relative inline-flex w-full items-center sm:w-auto">
          <Calendar
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 size-4 text-brand-primary"
          />
          <select
            id="dashboard-period-select"
            value={period}
            onChange={(event) =>
              onPeriodChange(event.target.value as DashboardPeriod)
            }
            className="h-10 w-full cursor-pointer appearance-none rounded-full border border-brand-border bg-white pl-9 pr-9 text-xs font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:w-48 sm:text-sm"
          >
            {periodOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-3.5 size-4 text-brand-text/70"
          />
        </div>
        <p className="text-[11px] text-brand-text/60">{dateRangeLabel}</p>
      </div>

      {/* Custom date inputs when Custom dates is active */}
      {period === "custom" && (
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="space-y-1">
            <label
              htmlFor="dashboard-from-date"
              className="block text-xs font-semibold text-brand-text/75"
            >
              From (UTC)
            </label>
            <input
              id="dashboard-from-date"
              type="date"
              value={fromDate}
              onChange={(event) => onFromDateChange(event.target.value)}
              className="h-10 rounded-full border border-brand-border bg-white px-3.5 text-xs font-medium text-brand-text shadow-2xs focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dashboard-to-date"
              className="block text-xs font-semibold text-brand-text/75"
            >
              To (UTC)
            </label>
            <input
              id="dashboard-to-date"
              type="date"
              value={toDate}
              onChange={(event) => onToDateChange(event.target.value)}
              className="h-10 rounded-full border border-brand-border bg-white px-3.5 text-xs font-medium text-brand-text shadow-2xs focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
            />
          </div>
        </div>
      )}

      {/* Practice exam pill */}
      <div className="space-y-1">
        <label
          htmlFor="dashboard-exam-select"
          className="block text-xs font-semibold text-brand-text/75"
        >
          Practice exam
        </label>
        <div className="relative inline-flex w-full items-center sm:w-auto">
          <BookOpen
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 size-4 text-brand-primary"
          />
          <select
            id="dashboard-exam-select"
            value={examFilter}
            onChange={(event) => onExamFilterChange(event.target.value)}
            className="h-10 w-full cursor-pointer appearance-none rounded-full border border-brand-border bg-white pl-9 pr-9 text-xs font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:w-48 sm:text-sm"
          >
            <option value="">All exams</option>
            {selectableExams.map((row) => (
              <option key={row.exam_id} value={row.exam_id}>
                {row.title}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-3.5 size-4 text-brand-text/70"
          />
        </div>
        <p className="text-[11px] text-brand-text/60">
          Applies to attempt-based figures
        </p>
      </div>

      {filtersIncomplete && (
        <p
          role="status"
          className="w-full text-xs font-medium text-brand-primary"
        >
          {!fromDate || !toDate
            ? "Select a start and end date to apply the custom period."
            : "The end date must not be before the start date."}
        </p>
      )}
    </form>
  );
}
