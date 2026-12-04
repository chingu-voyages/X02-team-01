import type { WrittenResponseDetail } from "@/types/exam-api.types";

interface ResponseRubricPanelProps {
  detail: WrittenResponseDetail;
}

export default function ResponseRubricPanel({
  detail,
}: ResponseRubricPanelProps) {
  return (
    <div className="space-y-5 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
      <div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-brand-text/60">
          Question
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-brand-text">
          {detail.question_text}
        </p>
      </div>

      <div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-brand-text/60">
          Learner response
        </h2>
        <p className="mt-2 whitespace-pre-wrap rounded-xl border border-brand-border/80 bg-brand-surface/60 p-4 text-sm leading-relaxed text-brand-text">
          {detail.learner_response}
        </p>
      </div>

      <div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-brand-text/60">
          Expected answer / rubric reference
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-brand-text/80">
          {detail.expected_answer ?? "No expected answer is configured."}
        </p>

        {detail.rubric.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text/60">
              Scoring criteria
            </h3>
            <ul className="mt-2 space-y-2">
              {detail.rubric.map((criterion) => (
                <li
                  key={criterion.position}
                  className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-sm text-brand-text"
                >
                  <span>
                    {criterion.position}. {criterion.name}
                  </span>
                  <span className="shrink-0 rounded-md bg-brand-primary/10 px-2 py-0.5 text-xs font-bold text-brand-primary">
                    +{criterion.points}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
