"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";
import { useParams } from "next/navigation";

import AdminQuestionForm from "@/features/admin/question-bank/AdminQuestionForm";

import { useDemoSession } from "@/features/auth/AuthProvider";

import { getAdminQuestionCategories } from "@/lib/admin-catalog-api";

import { ApiError } from "@/lib/api-client";

import {
  editManagedQuestion,
  getManagedQuestion,
} from "@/lib/admin-question-api";

import type { PracticeCategory } from "@/types/category-api.types";

import type {
  AdminQuestionDetail,
  AdminQuestionDraftEditRequest,
} from "@/types/admin-question-api.types";

type LoadStatus = "loading" | "ready" | "error";

export default function EditAdminQuestionPage() {
  const params = useParams<{
    questionId: string;
  }>();

  const { token, ready, handleError } = useDemoSession();

  const questionId = params.questionId;

  const [reloadKey, setReloadKey] = useState(0);
  const scope = useMemo(
    () => ({ questionId, token, ready, reloadKey, handleError }),
    [questionId, token, ready, reloadKey, handleError],
  );
  const activeScope = useRef<typeof scope | null>(null);
  const [loadedScope, setLoadedScope] = useState<typeof scope | null>(null);
  const [question, setQuestion] = useState<AdminQuestionDetail | null>(null);

  const [categories, setCategories] = useState<PracticeCategory[]>([]);

  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");

  const [loadError, setLoadError] = useState("");

  useLayoutEffect(() => {
    activeScope.current = scope;
    return () => { activeScope.current = null; };
  }, [scope]);

  useEffect(() => {
    if (!ready || !token) return;

    let cancelled = false;
    const isCurrent = () => !cancelled && activeScope.current === scope;

    Promise.all([
      getManagedQuestion(token, questionId),

      getAdminQuestionCategories(token),
    ])
      .then(([questionData, categoryData]) => {
        if (!isCurrent()) {
          return;
        }

        setLoadedScope(scope);
        setQuestion(questionData);

        setCategories(categoryData);

        setLoadStatus("ready");

        setLoadError("");
      })
      .catch((error: unknown) => {
        if (!isCurrent()) {
          return;
        }

        if (error instanceof ApiError && error.status === 401) {
          handleError(error);

          return;
        }

        setLoadedScope(scope);
        setLoadStatus("error");

        setLoadError(
          error instanceof ApiError && error.status === 404
            ? "Question not found or you do not have access to it."
            : "Unable to load the question editor.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [scope, ready, token, questionId, handleError]);

  if (!ready || !token) {
    return <p role="status">Checking session...</p>;
  }

  // Never render the previous record while a different route/session loads.
  if (
    loadStatus === "loading" ||
    loadedScope !== scope
  ) {
    return <p role="status">Loading question editor...</p>;
  }

  if (loadStatus === "error" || !question) {
    return (
      <div className="rounded-md border border-[#cfd2d5] bg-white p-6">
        <p role="alert" className="text-sm text-red-700">
          {loadError || "Unable to load the question editor."}
        </p>

        <button
          type="button"
          onClick={() => {
            setLoadStatus("loading");

            setReloadKey((value) => value + 1);
          }}
          className="mt-4 rounded-md bg-[#3d4145] px-4 py-2 text-sm text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  if (question.publication_status === "retired") {
    return (
      <div className="rounded-md border border-[#cfd2d5] bg-white p-6 text-sm text-[#687178]">
        Retired questions are read-only and cannot be edited.
      </div>
    );
  }

  if (
    question.publication_status !== "active" &&
    (question.publication_status !== "draft" || question.review_status !== "pending")
  ) {
    return (
      <div className="space-y-3 rounded-2xl border border-brand-border bg-white p-5 text-sm text-brand-text shadow-2xs sm:p-6">
        <p role="status" className="font-medium">
          This question is read-only in its current workflow state.
        </p>
        <p>Return to Question Details to see the current status and available actions.</p>
        <Link
          href={`/admin/questions/${encodeURIComponent(question.question_id)}`}
          className="inline-flex min-h-11 items-center rounded-xl border border-brand-border px-4 py-2 font-semibold text-brand-primary hover:bg-brand-surface focus-visible:ring-2 focus-visible:ring-brand-primary"
        >
          Back to Question
        </Link>
      </div>
    );
  }

  async function saveQuestion(payload: AdminQuestionDraftEditRequest) {
    // Use the original snapshot, not a newly fetched revision or a parsed Date.
    // Parsing last_updated would discard sub-millisecond precision.
    if (activeScope.current !== scope) {
      throw new ApiError(409, "This editor is no longer current.");
    }
    const revision = [
      question!.question_version_id,
      question!.last_updated,
      question!.review_status,
      question!.publication_status,
    ].join("|");
    const updated = await editManagedQuestion(
      token!,
      question!.question_id,
      payload,
      revision,
    );

    return updated;
  }

  return (
    <AdminQuestionForm
      key={question.question_version_id}
      mode="edit"
      token={token}
      categories={categories}
      initialQuestion={question}
      onUnauthorized={handleError}
      onSubmit={saveQuestion}
    />
  );
}
