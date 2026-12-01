"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";

import type {
  AdminCategoryCreateRequest,
  AdminCertification,
} from "@/features/admin/catalog/types/admin-catalog-api.types";

interface CreateCategoryFormProps {
  certifications: AdminCertification[];
  defaultCertificationId: string;
  saving: boolean;
  disabled?: boolean;
  onValidationError: (message: string) => void;
  onSubmit: (payload: AdminCategoryCreateRequest) => Promise<void>;
  onCancel: () => void;
}

export default function CreateCategoryForm({
  certifications,
  defaultCertificationId,
  saving,
  disabled = false,
  onValidationError,
  onSubmit,
  onCancel,
}: CreateCategoryFormProps) {
  const [certificationId, setCertificationId] = useState(
    () => defaultCertificationId || certifications[0]?.id || "",
  );
  const [name, setName] = useState("");

  const activeCertificationId = certifications.some(
    (item) => item.id === certificationId,
  )
    ? certificationId
    : (certifications[0]?.id ?? "");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || disabled) return;

    if (!activeCertificationId || !name.trim()) {
      onValidationError("Select a certification and enter a category name.");
      return;
    }

    await onSubmit({
      certification_id: activeCertificationId,
      name: name.trim(),
    });
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6"
    >
      <div className="border-b border-brand-border pb-4">
        <h2 className="text-lg font-bold text-brand-text">New Category</h2>
        <p className="mt-1 text-xs text-brand-text/65 sm:text-sm">
          New categories are created unpublished under the selected
          certification.
        </p>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
          <span>Certification *</span>
          <select
            value={activeCertificationId}
            onChange={(event) => setCertificationId(event.target.value)}
            disabled={saving || disabled}
            className="mt-1.5 min-h-11 w-full cursor-pointer rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
          >
            {certifications.map((certification) => (
              <option key={certification.id} value={certification.id}>
                {certification.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
          <span>Category Name *</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={saving || disabled}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
            placeholder="Scrum Fundamentals"
          />
        </label>
      </div>

      <div className="mt-5 flex flex-col-reverse gap-2.5 border-t border-brand-border pt-4 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving || disabled}
          className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={saving || disabled}
          className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 py-2 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          )}
          <span>{saving ? "Creating..." : "Create Category"}</span>
        </button>
      </div>
    </form>
  );
}
