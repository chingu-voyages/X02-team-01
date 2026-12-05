"use client";

import { Bookmark } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";

interface BookmarkQuestionButtonProps {
  isBookmarked?: boolean;
  isSaving?: boolean;
  canToggle?: boolean;
  disabled?: boolean;
  errorId?: string;
  onToggle: () => void;
}

export default function BookmarkQuestionButton({
  isBookmarked = false,
  isSaving = false,
  canToggle = false,
  disabled = false,
  errorId,
  onToggle,
}: BookmarkQuestionButtonProps) {
  const statusId = useId();

  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-pressed={isBookmarked}
        onClick={onToggle}
        disabled={!canToggle || isSaving || disabled}
        aria-describedby={errorId ? `${statusId} ${errorId}` : statusId}
        className={`min-h-11 h-auto w-full cursor-pointer whitespace-normal rounded-xl border px-4 py-3 text-sm font-semibold text-brand-text shadow-2xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto ${
          isBookmarked
            ? "border-brand-accent bg-brand-accent-tint hover:bg-brand-accent/30"
            : "border-brand-accent bg-white hover:bg-brand-accent-tint/50"
        }`}
      >
        <Bookmark
          aria-hidden="true"
          className="size-4 shrink-0 text-brand-accent"
          fill={isBookmarked ? "currentColor" : "none"}
        />
        <span>{isBookmarked ? "Bookmarked" : "Bookmark question"}</span>
      </Button>

      <span id={statusId} role="status" className="sr-only">
        {isSaving
          ? "Saving bookmark..."
          : isBookmarked
            ? "Question bookmarked"
            : "Question not bookmarked"}
      </span>
    </>
  );
}
