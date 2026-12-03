"use client";

import { useId } from "react";
import {
  AlertCircle,
  ChevronDown,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

import type {
  AdminCategory,
  AdminCertification,
} from "@/types/admin-catalog-api.types";
import type {
  AdminDifficulty,
  AdminQuestionType,
} from "@/types/admin-question-api.types";

export type WorkflowFilter =
  | "all"
  | "pending"
  | "changes_requested"
  | "submitted"
  | "in_review"
  | "review_queue"
  | "approved_draft"
  | "rejected"
  | "published"
  | "retired";

export type MediaFilter = "all" | "with_image" | "without_image";

export interface QuestionBankFilters {
  certification: string;
  category: string;
  questionType: "all" | AdminQuestionType;
  difficulty: "all" | AdminDifficulty;
  workflow: WorkflowFilter;
  media: MediaFilter;
}

interface SelectOption {
  value: string;
  label: string;
}

interface SelectFilterProps {
  label: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
}

function SelectFilter({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: SelectFilterProps) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block text-xs font-semibold text-brand-text/80">
        {label}
      </span>
      <div className="relative">
        <select
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          className="min-h-11 w-full min-w-0 cursor-pointer appearance-none rounded-xl border border-brand-border bg-white py-2 pl-3.5 pr-9 text-base font-medium text-brand-text transition-colors hover:border-brand-primary/60 focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-brand-surface/50 disabled:opacity-60 sm:text-sm"
        >
          {!options.some((option) => option.value === value) && (
            <option value={value}>Selected value (unavailable)</option>
          )}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-brand-text/60"
        />
      </div>
    </label>
  );
}

interface QuestionBankFiltersCardProps {
  filters: QuestionBankFilters;
  searchInput: string;
  filtersOpen: boolean;
  activeFiltersCount: number;
  hasFilters: boolean;
  certifications: readonly AdminCertification[];
  visibleCategories: readonly AdminCategory[];
  catalogLoaded: boolean;
  catalogLoading: boolean;
  catalogError: string | null;
  onSearchInputChange: (value: string) => void;
  onToggleFiltersOpen: () => void;
  onUpdateFilter: <K extends keyof QuestionBankFilters>(
    key: K,
    value: QuestionBankFilters[K],
  ) => void;
  onClearFilters: () => void;
  onRetryCatalog: () => void;
}

const questionTypeOptions: readonly SelectOption[] = [
  { value: "all", label: "All Types" },
  { value: "multiple_choice", label: "Multiple Choice" },
  { value: "short_answer", label: "Short Answer" },
];

const difficultyOptions: readonly SelectOption[] = [
  { value: "all", label: "All Difficulties" },
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

const workflowOptions: readonly SelectOption[] = [
  { value: "all", label: "All Workflow States" },
  { value: "pending", label: "Draft (not submitted)" },
  { value: "changes_requested", label: "Changes Requested" },
  { value: "submitted", label: "Submitted" },
  { value: "in_review", label: "In Review" },
  { value: "review_queue", label: "Review Queue (Submitted + In Review)" },
  { value: "approved_draft", label: "Approved Draft" },
  { value: "rejected", label: "Rejected" },
  { value: "published", label: "Published" },
  { value: "retired", label: "Retired" },
];

const mediaOptions: readonly SelectOption[] = [
  { value: "all", label: "All Media" },
  { value: "with_image", label: "With Image" },
  { value: "without_image", label: "Without Image" },
];

export default function QuestionBankFiltersCard({
  filters,
  searchInput,
  filtersOpen,
  activeFiltersCount,
  hasFilters,
  certifications,
  visibleCategories,
  catalogLoaded,
  catalogLoading,
  catalogError,
  onSearchInputChange,
  onToggleFiltersOpen,
  onUpdateFilter,
  onClearFilters,
  onRetryCatalog,
}: QuestionBankFiltersCardProps) {
  const filtersPanelId = useId();

  const certificationOptions: SelectOption[] = [
    { value: "all", label: "All Certifications" },
    ...certifications.map((item) => ({ value: item.id, label: item.name })),
  ];

  const categoryOptions: SelectOption[] = [
    { value: "all", label: "All Categories" },
    ...visibleCategories.map((item) => ({ value: item.id, label: item.name })),
  ];

  return (
    <section
      aria-label="Question Bank filters"
      className="min-w-0 space-y-4 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-5"
    >
      {/* Search bar */}
      <label className="relative block min-w-0">
        <span className="sr-only">Search questions</span>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-brand-primary"
        />
        <input
          type="search"
          value={searchInput}
          onChange={(event) => onSearchInputChange(event.target.value)}
          placeholder="Search question text, certification, category or full ID"
          className="min-h-11 w-full min-w-0 rounded-full border border-brand-border bg-brand-surface/35 py-2 pl-10 pr-4 text-base text-brand-text placeholder:text-brand-text/50 transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:text-sm"
        />
      </label>

      {/* Filter header & mobile disclosure toggle */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls={filtersPanelId}
          onClick={onToggleFiltersOpen}
          className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface sm:text-sm @min-[640px]/bank:hidden"
        >
          <SlidersHorizontal
            aria-hidden="true"
            className="size-4 shrink-0 text-brand-primary"
          />
          <span>
            Filters
            {activeFiltersCount > 0 ? ` (${activeFiltersCount} active)` : ""}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`size-4 shrink-0 text-brand-text/70 transition-transform ${
              filtersOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="hidden items-center gap-2 @min-[640px]/bank:flex">
          <span className="text-sm font-bold text-brand-text">Filters</span>
          {activeFiltersCount > 0 && (
            <span className="inline-flex items-center rounded-full bg-brand-surface px-2.5 py-0.5 text-xs font-bold text-brand-primary">
              {activeFiltersCount} active
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={!hasFilters}
          onClick={onClearFilters}
          className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
        >
          <X aria-hidden="true" className="size-3.5" />
          <span>Clear filters</span>
        </button>
      </div>

      {/* Catalog error banner */}
      {catalogError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-brand-accent/40 bg-brand-accent-tint/70 p-3.5 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between sm:text-sm"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-amber-900"
            />
            <p className="font-medium">{catalogError}</p>
          </div>
          <button
            type="button"
            onClick={onRetryCatalog}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-brand-primary bg-white px-3 py-1.5 text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-surface"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            <span>Retry catalog filters</span>
          </button>
        </div>
      )}

      {/* 6 Filter dropdowns */}
      <div
        id={filtersPanelId}
        className={`${
          filtersOpen ? "grid" : "hidden @min-[640px]/bank:grid"
        } min-w-0 grid-cols-1 gap-3.5 @min-[440px]/bank:grid-cols-2 @min-[760px]/bank:grid-cols-3`}
      >
        <SelectFilter
          label="Certification"
          value={filters.certification}
          disabled={!catalogLoaded}
          options={certificationOptions}
          onChange={(value) => onUpdateFilter("certification", value)}
        />

        <SelectFilter
          label="Category"
          value={filters.category}
          disabled={!catalogLoaded}
          options={categoryOptions}
          onChange={(value) => onUpdateFilter("category", value)}
        />

        <SelectFilter
          label="Question type"
          value={filters.questionType}
          options={questionTypeOptions}
          onChange={(value) =>
            onUpdateFilter(
              "questionType",
              value as QuestionBankFilters["questionType"],
            )
          }
        />

        <SelectFilter
          label="Difficulty"
          value={filters.difficulty}
          options={difficultyOptions}
          onChange={(value) =>
            onUpdateFilter(
              "difficulty",
              value as QuestionBankFilters["difficulty"],
            )
          }
        />

        <SelectFilter
          label="Workflow status"
          value={filters.workflow}
          options={workflowOptions}
          onChange={(value) =>
            onUpdateFilter("workflow", value as WorkflowFilter)
          }
        />

        <SelectFilter
          label="Media"
          value={filters.media}
          options={mediaOptions}
          onChange={(value) => onUpdateFilter("media", value as MediaFilter)}
        />

        {catalogLoading && (
          <p role="status" className="col-span-full text-xs text-brand-text/65">
            Loading certification and category options...
          </p>
        )}
      </div>
    </section>
  );
}
