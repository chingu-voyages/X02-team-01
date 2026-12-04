import type { ManualGradeHistoryItem } from "@/types/exam-api.types";

interface GradingHistorySectionProps {
  history: ManualGradeHistoryItem[];
}

export default function GradingHistorySection({
  history,
}: GradingHistorySectionProps) {
  return (
    <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
      <h2 className="text-base font-bold text-brand-text">Grading history</h2>
      {history.length === 0 ? (
        <p className="mt-2 text-sm text-brand-text/75">
          No grades have been recorded yet.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-brand-border text-xs font-bold uppercase tracking-wider text-brand-text/60">
                <th scope="col" className="py-2.5 pr-4">
                  Action
                </th>
                <th scope="col" className="py-2.5 pr-4">
                  Reviewer
                </th>
                <th scope="col" className="py-2.5 pr-4">
                  Score
                </th>
                <th scope="col" className="py-2.5">
                  Recorded
                </th>
              </tr>
            </thead>
            <tbody>
              {history.map((entry, index) => (
                <tr
                  key={`${entry.created_at}:${index}`}
                  className="border-b border-brand-border/70 last:border-0"
                >
                  <td className="py-2.5 pr-4 font-medium capitalize text-brand-text">
                    {entry.action}
                  </td>
                  <td className="py-2.5 pr-4 text-brand-text/80">
                    {entry.grader_role}
                  </td>
                  <td className="py-2.5 pr-4 font-semibold text-brand-text">
                    {entry.score}/{entry.max_points}
                  </td>
                  <td className="py-2.5 text-brand-text/75">
                    {entry.created_at}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
