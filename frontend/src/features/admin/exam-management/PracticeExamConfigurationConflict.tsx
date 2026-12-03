import type { AdminPracticeExam } from "@/types/admin-practice-exam-api.types";

interface Props {
  latest: AdminPracticeExam | null;
  error: string;
  busy: boolean;
  onReview: () => void;
  onUseLatest: () => void;
}

export default function PracticeExamConfigurationConflict({
  latest, error, busy, onReview, onUseLatest,
}: Props) {
  return (
    <section aria-label="Configuration conflict" className="min-w-0 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <div role="alert" className="space-y-1">
        <p className="font-semibold">This exam has changed</p>
        <p>Your changes were not saved. Your draft is still available below. Review the latest saved configuration before editing again.</p>
        {error && <p>{error}</p>}
      </div>
      {latest && (
        <div aria-live="polite" className="min-w-0 space-y-2 rounded-lg border border-brand-border bg-white p-3 text-brand-text">
          <p className="font-semibold">Latest saved configuration</p>
          <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
            {[
              ["Exam name", latest.name],
              ["Certification", latest.certification_name],
              ["Category", latest.category_name],
              ["Question count", latest.question_count ?? "Not configured"],
              ["Short answers", latest.short_answer_count ?? "Automatic"],
              ["Essays", latest.essay_count ?? "Automatic"],
              ["Status", latest.status],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 [overflow-wrap:anywhere]">
                <dt className="text-xs font-semibold">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>{latest.status === "published" ? "This exam is now published and cannot be edited." : "Using this configuration replaces your unsaved draft. You can copy your entries below first."}</p>
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="button" disabled={busy} onClick={onReview} className="min-h-11 rounded-xl border border-brand-primary bg-white px-4 py-2 font-semibold text-brand-primary focus-visible:outline-2 disabled:opacity-50">
          {busy ? "Loading configuration..." : latest ? "Check latest again" : "Review latest configuration"}
        </button>
        {latest && (
          <button type="button" disabled={busy} onClick={onUseLatest} className="min-h-11 rounded-xl bg-brand-primary px-4 py-2 font-semibold text-white focus-visible:outline-2 disabled:opacity-50">
            {latest.status === "published" ? "Discard draft and view exam" : "Replace draft with latest configuration"}
          </button>
        )}
      </div>
    </section>
  );
}
