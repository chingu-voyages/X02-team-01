"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Check,
  ClipboardCheck,
  FileImage,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import { useDemoSession } from "@/features/auth/AuthProvider";
import QuestionReviewActions from "@/features/admin/question-bank/QuestionReviewActions";
import { getManagedQuestion } from "@/lib/admin-question-api";
import { ApiError } from "@/lib/api-client";
import type { AdminQuestionDetail } from "@/types/admin-question-api.types";
import { shortQuestionId } from "@/lib/question-form-utils";

type LoadStatus = "loading" | "ready" | "error";
type SessionRole = "learner" | "contributor" | "administrator";

function questionTypeLabel(type: AdminQuestionDetail["question_type"]): string {
  if (type === "multiple_choice") return "Multiple Choice";
  if (type === "essay") return "Essay";
  return "Short Answer";
}

function publicationLabel(question: AdminQuestionDetail): string {
  if (question.publication_status === "retired") return "Retired";
  if (question.review_status === "rejected") return "Rejected";
  if (question.publication_status === "inactive") return "Inactive";
  if (question.publication_status === "active") return "Published";
  if (question.review_status === "submitted") return "Submitted";
  if (question.review_status === "in_review") return "In Review";
  if (question.review_status === "pending" && question.review_note) {
    return "Changes Requested";
  }
  return "Draft";
}

function publicationBadgeClasses(question: AdminQuestionDetail): string {
  if (question.publication_status === "active") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (question.review_status === "rejected") {
    return "border-red-200 bg-red-50 text-red-800";
  }
  if (
    question.publication_status === "retired" ||
    question.publication_status === "inactive"
  ) {
    return "border-brand-border bg-brand-surface/80 text-brand-text/70";
  }
  return "border-brand-accent/40 bg-brand-accent-tint text-amber-950";
}

function statusSpotlightClasses(question: AdminQuestionDetail): {
  card: string;
  dot: string;
  badge: string;
} {
  if (question.publication_status === "active") {
    return {
      card: "border-emerald-200 bg-emerald-50/80 text-emerald-950",
      dot: "bg-emerald-600",
      badge: "border-emerald-200 bg-white text-emerald-800",
    };
  }
  if (question.review_status === "rejected") {
    return {
      card: "border-red-200 bg-red-50/85 text-red-950",
      dot: "bg-red-600",
      badge: "border-red-200 bg-white text-red-800",
    };
  }
  if (
    question.publication_status === "retired" ||
    question.publication_status === "inactive"
  ) {
    return {
      card: "border-brand-border bg-brand-surface/70 text-brand-text",
      dot: "bg-brand-text/45",
      badge: "border-brand-border bg-white text-brand-text/75",
    };
  }
  return {
    card: "border-brand-accent/45 bg-brand-accent-tint/65 text-amber-950",
    dot: "bg-amber-600",
    badge: "border-brand-accent/40 bg-white text-amber-900",
  };
}

function roleFromToken(token: string | null): SessionRole | null {
  if (!token) return null;

  try {
    const parts = token.split(".");
    if (parts.length < 2 || !parts[1]) return null;

    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded)) as { role?: unknown };

    if (
      payload.role === "learner" ||
      payload.role === "contributor" ||
      payload.role === "administrator"
    ) {
      return payload.role;
    }

    return null;
  } catch {
    return null;
  }
}

function userIdFromToken(token: string | null): string | null {
  if (!token) return null;

  try {
    const parts = token.split(".");
    if (parts.length < 2 || !parts[1]) return null;

    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded)) as { sub?: unknown };

    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export default function QuestionDetailScreen() {
  const params = useParams<{ questionId: string }>();
  const { token, ready, handleError } = useDemoSession();

  const questionId = params.questionId;
  const role = roleFromToken(token);
  const isAdministrator = role === "administrator";
  const currentUserId = userIdFromToken(token);

  const [reloadKey, setReloadKey] = useState(0);
  const scope = useMemo(
    () => ({ questionId, token, ready, reloadKey, handleError }),
    [questionId, token, ready, reloadKey, handleError],
  );
  const activeScope = useRef<typeof scope | null>(null);
  const [loadedScope, setLoadedScope] = useState<typeof scope | null>(null);
  const [question, setQuestion] = useState<AdminQuestionDetail | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState("");
  useLayoutEffect(() => {
    activeScope.current = scope;
    return () => {
      activeScope.current = null;
    };
  }, [scope]);

  useEffect(() => {
    if (!ready || !token) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && activeScope.current === scope;

    getManagedQuestion(token, questionId)
      .then((data) => {
        if (!isCurrent()) return;
        setLoadedScope(scope);
        setQuestion(data);
        setLoadStatus("ready");
        setLoadError("");
      })
      .catch((error: unknown) => {
        if (!isCurrent()) return;
        if (error instanceof ApiError && error.status === 401) {
          handleError(error);
          return;
        }
        setLoadedScope(scope);
        setLoadStatus("error");
        setLoadError(
          error instanceof ApiError && error.status === 404
            ? "Question not found or you do not have access to it."
            : "Unable to load this question.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [scope, ready, token, questionId, handleError]);

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }

  if (loadStatus === "loading" || loadedScope !== scope) {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 text-sm text-brand-text/70"
      >
        <Loader2
          aria-hidden="true"
          className="size-4 animate-spin text-brand-primary"
        />
        <span>Loading question details...</span>
      </div>
    );
  }

  if (loadStatus === "error" || !question) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-white p-6 shadow-2xs sm:p-8">
        <div className="flex items-start gap-3">
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-red-600"
          />
          <div>
            <p role="alert" className="text-sm font-semibold text-red-900">
              {loadError || "Unable to load this question."}
            </p>
            <p className="mt-1 text-xs text-brand-text/65 sm:text-sm">
              Verify the question ID or check your permissions and try again.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setLoadStatus("loading");
              setReloadKey((value) => value + 1);
            }}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-brand-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-primary-dark"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            <span>Retry</span>
          </button>

          <Link
            href="/admin/questions"
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
          >
            Back to Question Bank
          </Link>
        </div>
      </div>
    );
  }

  const retired = question.publication_status === "retired";
  const readOnly =
    retired ||
    question.publication_status === "inactive" ||
    question.review_status === "rejected";

  const backAction = (
    <Link
      href="/admin/questions"
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
    >
      <ArrowLeft aria-hidden="true" className="size-4 text-brand-primary" />
      <span>Back to Question Bank</span>
    </Link>
  );

  const spotlight = statusSpotlightClasses(question);

  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6">
      <PageHeader
        stepLabel="Admin Console · Question Management"
        title={`Question Details — ${shortQuestionId(question.question_id)}`}
        subtitle={`${question.certification_name}${
          question.category_name ? ` · ${question.category_name}` : ""
        }`}
        action={backAction}
      />

      <QuestionReviewActions
        key={`${question.question_id}:${currentUserId ?? "unknown"}:${
          role ?? "unknown"
        }`}
        question={question}
        role={role}
        userId={currentUserId}
        token={token}
        onUpdated={(updated) => {
          if (activeScope.current === scope) setQuestion(updated);
        }}
        onUnauthorized={(error) => {
          if (activeScope.current === scope) handleError(error);
        }}
        onReload={() => {
          if (activeScope.current !== scope) return;
          setLoadStatus("loading");
          setReloadKey((value) => value + 1);
        }}
      />

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,0.9fr)]">
        {/* Main Question Content Card */}
        <article className="min-w-0 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs wrap-anywhere sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
              {retired ? "Status: Retired / Inactive" : "Question"}
            </p>

            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${publicationBadgeClasses(
                question,
              )}`}
            >
              {publicationLabel(question)}
            </span>
          </div>

          <h2 className="mt-3 text-lg font-bold leading-relaxed text-brand-text sm:text-xl">
            {question.question_text}
          </h2>

          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-y border-brand-border py-3 text-xs font-medium text-brand-text/75 sm:text-sm">
            <span>Type: {questionTypeLabel(question.question_type)}</span>
            <span>Category: {question.category_name ?? "Uncategorized"}</span>
            <span>Status: {publicationLabel(question)}</span>
            <span>Version: v{question.version_number}</span>
            <span className="capitalize">
              Difficulty: {question.difficulty}
            </span>
          </div>

          {/* Question Image */}
          {question.images.length > 0 && (
            <div className="mt-6">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-brand-text/65">
                Question Image
              </p>

              <div className="space-y-4">
                {question.images.map((image) => (
                  <figure
                    key={image.id}
                    className="rounded-xl border border-brand-border bg-brand-surface/35 p-4"
                  >
                    {image.url ? (
                      <>
                        {/* Native img supports runtime Cloudflare R2 URLs. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={image.url}
                          alt={image.alt_text}
                          className="mx-auto h-auto max-h-120 max-w-full rounded-lg object-contain"
                        />
                      </>
                    ) : (
                      <div
                        role="status"
                        className="rounded-xl border border-dashed border-brand-border bg-white px-4 py-8 text-center"
                      >
                        <FileImage
                          aria-hidden="true"
                          className="mx-auto size-6 text-brand-primary"
                        />
                        <p className="mt-2 text-sm font-semibold text-brand-text">
                          Image unavailable
                        </p>
                      </div>
                    )}

                    <figcaption className="mt-3 border-t border-brand-border pt-3 text-xs leading-5 text-brand-text/70">
                      <span className="font-semibold text-brand-text">
                        Alt text:
                      </span>{" "}
                      {image.alt_text}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          )}

          {/* Answer Options (MCQ) */}
          {question.question_type === "multiple_choice" && (
            <div className="mt-6">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-brand-text/65">
                Answer Options
              </p>

              <div className="space-y-2.5">
                {question.options.map((option, index) => (
                  <div
                    key={`${option.position}-${option.option_text}`}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                      option.is_correct
                        ? "border-emerald-200 bg-emerald-50/75 font-semibold text-emerald-950"
                        : "border-brand-border bg-white text-brand-text"
                    }`}
                  >
                    <span>
                      {String.fromCharCode(65 + index)}. {option.option_text}
                    </span>

                    {option.is_correct && (
                      <Check
                        aria-label="Correct answer"
                        className="size-4 shrink-0 text-emerald-700"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Model Answer & Rubric (Written) */}
          {question.question_type !== "multiple_choice" && (
            <div className="mt-6">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-brand-text/65">
                Model answer &amp; scoring rubric
              </p>

              <div className="rounded-xl border border-brand-border bg-brand-surface/40 p-4 text-sm leading-6 text-brand-text">
                {question.expected_answer ?? "No expected answer stored."}
              </div>

              {(question.rubric?.length ?? 0) > 0 && (
                <ul className="mt-3 space-y-2">
                  {(question.rubric ?? []).map((criterion) => (
                    <li
                      key={criterion.position}
                      className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm text-brand-text"
                    >
                      <span>
                        {criterion.position}. {criterion.name}
                      </span>

                      <span className="shrink-0 rounded-full bg-brand-surface px-2.5 py-0.5 text-xs font-bold text-brand-primary">
                        +{criterion.points}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Explanation */}
          <div className="mt-6">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-brand-text/65">
              Explanation / Rubric
            </p>

            <div className="rounded-xl border border-brand-border bg-brand-surface/40 p-4 text-sm leading-6 text-brand-text/85">
              {question.explanation ?? "No explanation provided."}
            </div>
          </div>

          {question.images.length === 0 && (
            <div className="mt-5 flex items-center gap-2 rounded-xl border border-brand-border bg-brand-surface/35 px-4 py-3 text-xs text-brand-text/65">
              <FileImage
                aria-hidden="true"
                className="size-4 shrink-0 text-brand-primary"
              />
              <span>No image is attached to this question version.</span>
            </div>
          )}

          {readOnly && (
            <p className="mt-5 text-xs text-brand-text/65 sm:text-sm">
              Inactive records are read-only. There is no permanent-delete
              action.
            </p>
          )}
        </article>

        {/* Record History Sidebar */}
        <aside className="min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-2xs wrap-anywhere">
          {/* Tinted Header Strip */}
          <div className="flex items-center gap-2.5 border-b border-brand-border bg-brand-surface/65 px-5 py-4 sm:px-6">
            <span
              aria-hidden="true"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-white text-brand-primary shadow-2xs"
            >
              <History className="size-4" />
            </span>
            <h2 className="text-base font-bold text-brand-text sm:text-lg">
              Record history
            </h2>
          </div>

          <div className="space-y-4 p-5 text-sm sm:p-6">
            {/* Color-Coded Status Spotlight */}
            <div className={`rounded-xl border p-4 ${spotlight.card}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-2 font-bold">
                  <span
                    aria-hidden="true"
                    className={`size-2.5 shrink-0 rounded-full ${spotlight.dot}`}
                  />
                  <span>{publicationLabel(question)}</span>
                </p>

                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold ${spotlight.badge}`}
                >
                  v{question.version_number}
                </span>
              </div>

              <p className="mt-1.5 text-xs opacity-80">
                Current version v{question.version_number}
              </p>
            </div>

            {/* Review Status Tile */}
            <div className="rounded-xl border border-brand-border bg-brand-surface/35 p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                <ClipboardCheck aria-hidden="true" className="size-3.5" />
                <span>Review status</span>
              </p>

              <p className="mt-1.5 text-sm font-semibold capitalize text-brand-text">
                {question.review_status.replace(/_/g, " ")}
              </p>
            </div>

            {/* Permissions Tile */}
            <div className="rounded-xl border border-brand-border bg-brand-surface/35 p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                <ShieldCheck aria-hidden="true" className="size-3.5" />
                <span>Permissions</span>
              </p>

              <p className="mt-1.5 text-xs leading-5 text-brand-text/75">
                {isAdministrator
                  ? "Administrator actions depend on the current review and publication state."
                  : "Contributors can edit and submit their own drafts. Review decisions and publication are Administrator-only."}
              </p>
            </div>

            {/* Retired Historical Attempts Notice */}
            {retired && (
              <div className="rounded-xl border border-brand-secondary bg-brand-surface p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Archive aria-hidden="true" className="size-3.5 shrink-0" />
                  <span>Historical learner attempts</span>
                </p>

                <p className="mt-1.5 text-xs leading-5 text-brand-text/75">
                  Past attempts keep the original pinned question version,
                  responses, results, and media.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
