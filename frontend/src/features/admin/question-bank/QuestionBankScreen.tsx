"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Loader2, Plus, RotateCcw, Upload } from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import AdminAccessDenied from "@/features/admin/dashboard/AdminAccessDenied";
import { useDemoSession } from "@/features/auth/AuthProvider";
import {
  getAdminCategories,
  getAdminCertifications,
} from "@/lib/admin-catalog-api";
import { getManagedQuestions } from "@/lib/admin-question-api";
import { ApiError } from "@/lib/api-client";
import type {
  AdminCategory,
  AdminCertification,
} from "@/types/admin-catalog-api.types";
import type {
  AdminQuestionBankListResponse,
  AdminQuestionBankQuery,
} from "@/types/admin-question-api.types";
import QuestionBankFiltersCard, {
  type QuestionBankFilters,
  type WorkflowFilter,
} from "./QuestionBankFiltersCard";
import QuestionBankResults from "./QuestionBankResults";

type RequestState<T> = {
  token: string;
  // Compare by identity, not by serialized filter values (A → B → A).
  key: object;
} & (
  | { status: "ready"; data: T }
  | { status: "error" | "forbidden"; message: string }
);

interface CatalogData {
  certifications: AdminCertification[];
  categories: AdminCategory[];
}

const pageSize = 50;

const emptyFilters: QuestionBankFilters = {
  certification: "all",
  category: "all",
  questionType: "all",
  difficulty: "all",
  workflow: "all",
  media: "all",
};

const validWorkflowParams = new Set<WorkflowFilter>([
  "pending",
  "changes_requested",
  "submitted",
  "in_review",
  "review_queue",
  "approved_draft",
  "rejected",
  "published",
  "retired",
]);

function initialWorkflowFromParam(param: string | null): WorkflowFilter {
  if (param && validWorkflowParams.has(param as WorkflowFilter)) {
    return param as WorkflowFilter;
  }
  return "all";
}

function workflowQuery(
  workflow: WorkflowFilter,
): Pick<AdminQuestionBankQuery, "review_status" | "publication_status"> {
  switch (workflow) {
    case "pending":
      return { review_status: "unsubmitted" };
    case "changes_requested":
    case "submitted":
    case "in_review":
    case "rejected":
      return { review_status: workflow };
    case "review_queue":
      return { review_status: "review_queue" };
    case "approved_draft":
      return { review_status: "approved", publication_status: "draft" };
    case "published":
      return { publication_status: "active" };
    case "retired":
      return { publication_status: "retired" };
    default:
      return {};
  }
}

// Presentation only: the server authorizes every question operation.
function userIdFromToken(token: string | null): string | null {
  try {
    const encoded = token?.split(".")[1];
    if (!encoded) return null;
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(
      atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")),
    ) as { sub?: unknown };
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export default function QuestionBankScreen() {
  const { token, role, ready, handleError } = useDemoSession();
  const searchParams = useSearchParams();

  const [filters, setFilters] = useState<QuestionBankFilters>(() => ({
    ...emptyFilters,
    workflow: initialWorkflowFromParam(searchParams.get("review_status")),
  }));
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [catalogReloadKey, setCatalogReloadKey] = useState(0);

  const [bankState, setBankState] =
    useState<RequestState<AdminQuestionBankListResponse> | null>(null);
  const [catalogState, setCatalogState] =
    useState<RequestState<CatalogData> | null>(null);

  const resultsId = useId();
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return;
    const timeout = window.setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [searchInput, search]);

  const catalogKey = useMemo(
    () => ({ ready, token, role, catalogReloadKey, handleError }),
    [ready, token, role, catalogReloadKey, handleError],
  );
  const activeCatalogKey = useRef<object | null>(null);

  useLayoutEffect(() => {
    activeCatalogKey.current = catalogKey;
    return () => {
      activeCatalogKey.current = null;
    };
  }, [catalogKey]);
  const catalog =
    catalogState?.token === token && catalogState.key === catalogKey
      ? catalogState
      : null;

  useEffect(() => {
    if (!ready || !token || role === "learner") return;
    let cancelled = false;
    const isCurrent = () => !cancelled && activeCatalogKey.current === catalogKey;

    Promise.all([getAdminCertifications(token), getAdminCategories(token)])
      .then(([certifications, categories]) => {
        if (isCurrent()) {
          setCatalogState({
            token,
            key: catalogKey,
            status: "ready",
            data: { certifications, categories },
          });
        }
      })
      .catch((error: unknown) => {
        if (!isCurrent()) return;
        if (error instanceof ApiError && error.status === 401) {
          handleError(error);
          return;
        }
        setCatalogState({
          token,
          key: catalogKey,
          status: "error",
          message:
            "Catalog filters could not be loaded. You can still search and use the other filters.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [ready, token, role, catalogKey, handleError]);

  const query = useMemo<AdminQuestionBankQuery>(
    () => ({
      page,
      page_size: pageSize,
      ...workflowQuery(filters.workflow),
      ...(search ? { search } : {}),
      ...(filters.certification !== "all"
        ? { certification_id: filters.certification }
        : {}),
      ...(filters.category !== "all" ? { category_id: filters.category } : {}),
      ...(filters.questionType !== "all"
        ? { question_type: filters.questionType }
        : {}),
      ...(filters.difficulty !== "all"
        ? { difficulty: filters.difficulty }
        : {}),
      ...(filters.media !== "all"
        ? { has_image: filters.media === "with_image" }
        : {}),
    }),
    [page, search, filters],
  );

  const requestKey = useMemo(
    () => ({ ready, token, role, reloadKey, query, handleError }),
    [ready, token, role, reloadKey, query, handleError],
  );
  const activeRequestKey = useRef<object | null>(null);

  useLayoutEffect(() => {
    activeRequestKey.current = requestKey;
    return () => {
      activeRequestKey.current = null;
    };
  }, [requestKey]);
  const bank =
    bankState?.token === token && bankState.key === requestKey
      ? bankState
      : null;

  useEffect(() => {
    if (!ready || !token || role === "learner") return;
    let cancelled = false;
    const isCurrent = () => !cancelled && activeRequestKey.current === requestKey;

    getManagedQuestions(token, query)
      .then((response) => {
        if (!isCurrent()) return;
        const lastPage = Math.max(1, Math.ceil(response.count / pageSize));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setBankState({
          token,
          key: requestKey,
          status: "ready",
          data: response,
        });
      })
      .catch((error: unknown) => {
        if (!isCurrent()) return;
        if (error instanceof ApiError && error.status === 401) {
          handleError(error);
          return;
        }
        if (error instanceof ApiError && error.status === 403) {
          setBankState({
            token,
            key: requestKey,
            status: "forbidden",
            message:
              "Your account does not have permission to manage the question bank.",
          });
          return;
        }
        setBankState({
          token,
          key: requestKey,
          status: "error",
          message:
            "Unable to load questions. Check your connection and try again. Your search and filters have been kept.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [ready, token, role, requestKey, query, page, handleError]);

  const catalogData = catalog?.status === "ready" ? catalog.data : null;

  const visibleCategories = useMemo(
    () =>
      (catalogData?.categories ?? [])
        .filter(
          (category) =>
            filters.certification === "all" ||
            category.certification_id === filters.certification,
        )
        .sort((left, right) => left.name.localeCompare(right.name)),
    [catalogData, filters.certification],
  );

  const activeFiltersCount = Object.values(filters).filter(
    (value) => value !== "all",
  ).length;
  const hasFilters =
    activeFiltersCount > 0 || searchInput.trim() !== "" || search !== "";
  const searchPending = searchInput.trim() !== search;
  const forbidden = bank?.status === "forbidden" || role === "learner";
  const canManage =
    !forbidden && (role === "administrator" || role === "contributor");

  function updateFilter<K extends keyof QuestionBankFilters>(
    key: K,
    value: QuestionBankFilters[K],
  ) {
    setFilters((previous) => ({
      ...previous,
      [key]: value,
      ...(key === "certification" ? { category: "all" } : {}),
    }));
    setPage(1);
  }

  function clearFilters() {
    setSearchInput("");
    setSearch("");
    setFilters(emptyFilters);
    setPage(1);
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    resultsHeadingRef.current?.focus();
  }

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }

  if (forbidden) {
    return <AdminAccessDenied />;
  }

  const headerActions = canManage ? (
    <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:flex sm:items-center">
      <Link
        href="/admin/questions/import"
        className="inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-center text-xs font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface sm:text-sm"
      >
        <Upload
          aria-hidden="true"
          className="size-4 shrink-0 text-brand-primary"
        />
        <span>Import Questions</span>
      </Link>

      <Link
        href="/admin/questions/new"
        className="inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-center text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark sm:text-sm"
      >
        <Plus aria-hidden="true" className="size-4 shrink-0" />
        <span>Create Question</span>
      </Link>
    </div>
  ) : undefined;

  return (
    <section className="@container/bank mx-auto max-w-6xl min-w-0 space-y-6 wrap-anywhere">
      <PageHeader
        stepLabel="Admin Console · Content Management"
        title="Question Bank"
        subtitle="Search, filter and manage practice questions across the bank."
        action={headerActions}
      />

      <QuestionBankFiltersCard
        filters={filters}
        searchInput={searchInput}
        filtersOpen={filtersOpen}
        activeFiltersCount={activeFiltersCount}
        hasFilters={hasFilters}
        certifications={catalogData?.certifications ?? []}
        visibleCategories={visibleCategories}
        catalogLoaded={Boolean(catalogData)}
        catalogLoading={!catalog}
        catalogError={catalog?.status === "error" ? catalog.message : null}
        onSearchInputChange={setSearchInput}
        onToggleFiltersOpen={() => setFiltersOpen((open) => !open)}
        onUpdateFilter={updateFilter}
        onClearFilters={clearFilters}
        onRetryCatalog={() => setCatalogReloadKey((value) => value + 1)}
      />

      <section aria-labelledby={resultsId} className="min-w-0 space-y-3">
        <h2
          id={resultsId}
          ref={resultsHeadingRef}
          tabIndex={-1}
          className="scroll-mt-24 text-base font-bold text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-lg"
        >
          Questions
        </h2>

        {!bank || searchPending ? (
          <div
            role="status"
            className="flex min-w-0 items-center gap-3 rounded-2xl border border-brand-border bg-white p-5 text-sm text-brand-text/75 shadow-2xs"
          >
            <Loader2
              aria-hidden="true"
              className="size-5 shrink-0 animate-spin text-brand-primary"
            />
            <span>
              {bankState?.token === token
                ? "Updating questions..."
                : "Loading question bank..."}
            </span>
          </div>
        ) : bank.status === "error" ? (
          <div
            role="alert"
            className="space-y-3 rounded-2xl border border-red-200 bg-red-50/90 p-5 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-red-600"
              />
              <p className="font-medium">{bank.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-primary bg-white px-4 py-2 text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-surface sm:text-sm"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          bank.status === "ready" && (
            <QuestionBankResults
              items={bank.data.items}
              totalCount={bank.data.count}
              page={page}
              pageSize={pageSize}
              onPageChange={changePage}
              role={role}
              userId={userIdFromToken(token)}
              hasFilters={hasFilters}
              onClearFilters={clearFilters}
            />
          )
        )}
      </section>
    </section>
  );
}
