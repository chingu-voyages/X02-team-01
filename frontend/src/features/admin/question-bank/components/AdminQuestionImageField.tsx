"use client";

import { useEffect, useMemo } from "react";
import { ImagePlus, RotateCcw, Trash2 } from "lucide-react";

import type { AdminQuestionImage } from "@/features/admin/question-bank/types/admin-question-api.types";

type Props = {
  existingImage?: AdminQuestionImage;
  selectedFile: File | null;
  altText: string;
  removeExisting: boolean;
  disabled?: boolean;
  error?: string;
  onFileChange: (file: File | null) => void;
  onAltTextChange: (value: string) => void;
  onRemoveExisting: () => void;
  onRestoreExisting: () => void;
};

export default function AdminQuestionImageField({
  existingImage,
  selectedFile,
  altText,
  removeExisting,
  disabled = false,
  error,
  onFileChange,
  onAltTextChange,
  onRemoveExisting,
  onRestoreExisting,
}: Props) {
  const localPreview = useMemo(() => {
    if (!selectedFile) return null;
    return URL.createObjectURL(selectedFile);
  }, [selectedFile]);

  useEffect(() => {
    if (!localPreview) return;
    return () => {
      URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  const previewUrl =
    localPreview || (!removeExisting ? existingImage?.url : null);
  const hasExisting = Boolean(existingImage);
  const hasImage = Boolean(
    selectedFile || (existingImage && !removeExisting),
  );

  return (
    <div className="mt-5 rounded-xl border border-brand-border bg-brand-surface/25 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-brand-text/80 sm:text-sm">
            Question image
          </p>

          <p className="mt-1 text-xs leading-5 text-brand-text/65">
            Optional. PNG, JPEG, or WebP. Maximum 5 MB.
          </p>
        </div>

        {hasExisting && !removeExisting && (
          <button
            type="button"
            disabled={disabled}
            onClick={onRemoveExisting}
            className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
            <span>Remove image</span>
          </button>
        )}

        {hasExisting && removeExisting && (
          <button
            type="button"
            disabled={disabled}
            onClick={onRestoreExisting}
            className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-xl border border-brand-border bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw aria-hidden="true" className="size-3.5 text-brand-primary" />
            <span>Restore image</span>
          </button>
        )}
      </div>

      {previewUrl && (
        <div className="mt-4 rounded-xl border border-brand-border bg-white p-3">
          {/* Native img supports runtime R2 URLs and local blob previews. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt={altText || "Question image preview"}
            className="mx-auto h-auto max-h-72 max-w-full rounded-lg object-contain"
          />
        </div>
      )}

      {removeExisting && !selectedFile && (
        <div className="mt-4 rounded-xl border border-dashed border-brand-border bg-white px-4 py-5 text-center text-xs text-brand-text/65">
          The current image will be removed when you save.
        </div>
      )}

      <div className="mt-4">
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2 text-xs font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface focus-within:ring-2 focus-within:ring-brand-primary sm:text-sm">
          <ImagePlus aria-hidden="true" className="size-4 text-brand-primary" />
          <span>{hasImage ? "Choose replacement" : "Choose image"}</span>

          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={disabled}
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              onFileChange(file);
              event.target.value = "";
            }}
            className="sr-only"
          />
        </label>

        {selectedFile && (
          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-brand-text/75">
            <span className="font-medium">{selectedFile.name}</span>

            <button
              type="button"
              disabled={disabled}
              onClick={() => onFileChange(null)}
              className="cursor-pointer font-semibold text-brand-primary underline underline-offset-2 hover:text-brand-primary-dark"
            >
              Clear selection
            </button>
          </div>
        )}
      </div>

      {hasImage && (
        <label className="mt-4 block text-xs font-semibold text-brand-text/80 sm:text-sm">
          <span>Alt text *</span>

          <textarea
            value={altText}
            disabled={disabled}
            onChange={(event) => onAltTextChange(event.target.value)}
            placeholder="Describe the information shown in this image..."
            rows={3}
            className="mt-1.5 w-full resize-y rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-normal text-brand-text transition-colors focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:bg-brand-surface/70 sm:text-sm"
          />

          <span className="mt-1.5 block text-xs font-normal leading-5 text-brand-text/65">
            Describe the information a learner needs from the image.
          </span>
        </label>
      )}

      {error && (
        <p className="mt-3 text-xs font-medium text-red-700">{error}</p>
      )}
    </div>
  );
}