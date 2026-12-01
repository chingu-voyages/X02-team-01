"use client";

import type {
  AdminCategory,
  AdminCertification,
} from "@/features/admin/catalog/types/admin-catalog-api.types";

type CertificationCardProps = {
  certification: AdminCertification;
  categories: AdminCategory[];
  changingPublicationId: string | null;
  disabled?: boolean;
  onToggleCertification: (certification: AdminCertification) => void;
  onToggleCategory: (category: AdminCategory) => void;
};

export default function CertificationCard({
  certification,
  categories,
  changingPublicationId,
  disabled = false,
  onToggleCertification,
  onToggleCategory,
}: CertificationCardProps) {
  const isUpdatingCertification = changingPublicationId === certification.id;

  return (
    <article className="overflow-hidden rounded-2xl border border-brand-border bg-white text-brand-text shadow-2xs">
      {/* Certification Header */}
      <div className="flex flex-col gap-4 border-b border-brand-border bg-brand-surface/55 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-bold text-brand-text">
              {certification.name}
            </h2>

            <span className="rounded-md bg-brand-surface px-2.5 py-0.5 text-xs font-bold tracking-wide text-brand-primary">
              {certification.code}
            </span>

            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                certification.is_published
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-brand-border bg-white text-brand-text/70"
              }`}
            >
              {certification.is_published ? "Published" : "Draft"}
            </span>
          </div>

          <p className="mt-2 text-xs font-medium text-brand-text/70 sm:text-sm">
            Passing score:{" "}
            {certification.passing_threshold_pct ?? "Not configured"}%{" · "}
            Feedback: {certification.feedback_mode}
          </p>
        </div>

        <button
          type="button"
          disabled={disabled || isUpdatingCertification}
          onClick={() => onToggleCertification(certification)}
          className="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-4 py-2 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
        >
          {isUpdatingCertification
            ? "Updating..."
            : certification.is_published
              ? "Unpublish Certification"
              : "Publish Certification"}
        </button>
      </div>

      {/* Nested Categories List */}
      <div className="p-5 sm:px-6">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-brand-text/65">
            Categories
          </h3>

          <span className="rounded-full bg-brand-surface px-2.5 py-0.5 text-xs font-bold text-brand-primary">
            {categories.length} total
          </span>
        </div>

        {categories.length === 0 ? (
          <div className="rounded-xl border border-dashed border-brand-border bg-brand-surface/35 p-6 text-center text-sm text-brand-text/70">
            No categories have been created for this certification.
          </div>
        ) : (
          <div className="divide-y divide-brand-border overflow-hidden rounded-xl border border-brand-border">
            {categories.map((category) => {
              const isUpdatingCategory = changingPublicationId === category.id;

              return (
                <div
                  key={category.id}
                  className="flex flex-col gap-3 bg-white p-4 transition-colors hover:bg-brand-surface/35 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-brand-text">
                      {category.name}
                    </p>

                    <div className="mt-1 flex items-center gap-1.5 text-xs">
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${
                          category.is_published
                            ? "bg-emerald-600"
                            : "bg-brand-text/35"
                        }`}
                      />
                      <span
                        className={
                          category.is_published
                            ? "font-semibold text-emerald-800"
                            : "text-brand-text/65"
                        }
                      >
                        {category.is_published
                          ? "Published category"
                          : "Draft category"}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={disabled || isUpdatingCategory}
                    onClick={() => onToggleCategory(category)}
                    className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-brand-surface/45 px-4 py-1.5 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                  >
                    {isUpdatingCategory
                      ? "Updating..."
                      : category.is_published
                        ? "Unpublish"
                        : "Publish"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
}
