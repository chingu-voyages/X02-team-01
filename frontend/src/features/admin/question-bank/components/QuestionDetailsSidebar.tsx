"use client";

import type { AdminDifficulty } from "@/features/admin/question-bank/types/admin-question-api.types";

interface QuestionDetailsSidebarProps {
  statusText: string;
  difficulty: AdminDifficulty;
  disabled: boolean;
  publishedRevision: boolean;
  versionNumber?: number;
  onDifficultyChange: (difficulty: AdminDifficulty) => void;
}

export default function QuestionDetailsSidebar({
  statusText,
  difficulty,
  disabled,
  publishedRevision,
  versionNumber,
  onDifficultyChange,
}: QuestionDetailsSidebarProps) {
  return (
    <aside className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
      <h2 className="text-base font-bold text-brand-text sm:text-lg">
        Question details
      </h2>

      <label className="mt-5 block text-xs font-semibold text-brand-text/80 sm:text-sm">
        <span>Status</span>
        <input
          value={statusText}
          readOnly
          className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border bg-brand-surface/60 px-3.5 py-2 text-base font-semibold text-brand-primary sm:text-sm"
        />
      </label>

      <label className="mt-5 block text-xs font-semibold text-brand-text/80 sm:text-sm">
        <span>Difficulty</span>
        <select
          value={difficulty}
          disabled={disabled}
          onChange={(event) =>
            onDifficultyChange(event.target.value as AdminDifficulty)
          }
          className="mt-1.5 min-h-11 w-full cursor-pointer rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-brand-surface/70 sm:text-sm"
        >
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </label>

      <div className="mt-5">
        <p className="text-xs font-semibold text-brand-text/80 sm:text-sm">
          Tags
        </p>

        <div className="mt-1.5 rounded-xl border border-brand-border bg-brand-surface/45 px-3.5 py-3 text-xs leading-5 text-brand-text/65">
          Tags are not included in the current MVP data model.
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-brand-border bg-brand-surface/30 p-4">
        <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
          Image support
        </p>

        <p className="mt-1.5 text-xs leading-5 text-brand-text/70">
          PNG, JPEG, and WebP images are supported. Images are uploaded through
          the backend and stored in Cloudflare R2.
        </p>
      </div>

      <p className="mt-4 text-xs leading-5 text-brand-text/65">
        {publishedRevision && versionNumber !== undefined
          ? `Published version v${versionNumber} stays unchanged until approval.`
          : "Only an Administrator can approve or publish questions."}
      </p>
    </aside>
  );
}
