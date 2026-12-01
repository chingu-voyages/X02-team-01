"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  FolderPlus,
  Loader2,
  Plus,
  RotateCcw,
} from "lucide-react";

import PageHeader from "@/shared/components/layouts/PageHeader";
import AdminAccessDenied from "@/features/admin/shared/components/AdminAccessDenied";
import { useDemoSession } from "@/features/auth/AuthProvider";
import AdminQuestionForm from "@/features/admin/question-bank/components/AdminQuestionForm";
import { getAdminQuestionCategories } from "@/features/admin/catalog/api/admin-catalog-api";
import { createManagedQuestion } from "@/features/admin/question-bank/api/admin-question-api";
import { ApiError } from "@/shared/api/api-client";
import type { AdminQuestionDraftCreateRequest } from "@/features/admin/question-bank/types/admin-question-api.types";
import type { PracticeCategory } from "@/features/admin/catalog/types/category-api.types";

type LoadStatus = "loading" | "ready" | "error";

export default function CreateQuestionScreen() {
  const { token, ready, role, handleError } = useDemoSession();
  const [categories, setCategories] = useState<PracticeCategory[]>([]);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!ready || !token || role === "learner") return;

    let cancelled = false;

    getAdminQuestionCategories(token)
      .then((data) => {
        if (cancelled) return;
        setCategories(data);
        setLoadStatus("ready");
        setLoadError("");
      })
      .catch((error: unknown) => {
        if (cancelled) return;

        if (error instanceof ApiError && error.status === 401) {
          handleError(error);
          return;
        }

        setLoadStatus("error");
        setLoadError("Unable to load certification/category options.");
      });

    return () => {
      cancelled = true;
    };
  }, [handleError, ready, reloadKey, role, token]);

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }

  if (role === "learner") {
    return <AdminAccessDenied />;
  }

  if (loadStatus === "loading") {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 text-sm text-brand-text/70"
      >
        <Loader2
          aria-hidden="true"
          className="size-4 animate-spin text-brand-primary"
        />
        <span>Loading question form...</span>
      </div>
    );
  }

  if (loadStatus === "error") {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-white p-6 shadow-2xs sm:p-8">
        <div className="flex items-start gap-3">
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-red-600"
          />
          <div>
            <p role="alert" className="text-sm font-semibold text-red-900">
              {loadError}
            </p>
            <p className="mt-1 text-xs text-brand-text/65 sm:text-sm">
              Check your network connection and try loading the catalog again.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setLoadStatus("loading");
            setReloadKey((value) => value + 1);
          }}
          className="mt-5 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-primary bg-white px-4 py-2 text-sm font-semibold text-brand-primary transition-colors hover:bg-brand-surface"
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (categories.length === 0) {
    return (
      <section className="mx-auto max-w-6xl min-w-0 space-y-6">
        <PageHeader
          stepLabel="Admin Console · Question Management"
          title="Create Question"
          subtitle="Create a new question. Newly saved content remains a Draft."
          action={
            <Link
              href="/admin/questions"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
            >
              <ArrowLeft
                aria-hidden="true"
                className="size-4 text-brand-primary"
              />
              <span>Back to Question Bank</span>
            </Link>
          }
        />

        <div className="rounded-2xl border border-brand-border bg-white p-6 shadow-2xs sm:p-8">
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-brand-border bg-brand-surface/35 px-6 py-10 text-center">
            <span
              aria-hidden="true"
              className="inline-flex size-12 items-center justify-center rounded-full bg-brand-surface text-brand-primary"
            >
              <FolderPlus className="size-5" />
            </span>

            <p className="mt-4 text-base font-bold text-brand-text">
              No categories available yet
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-5 text-brand-text/65 sm:text-sm">
              No categories are currently available for question creation.
              Create a category in the admin catalog first.
            </p>

            <Link
              href="/admin/catalog"
              className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-primary px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-primary-dark sm:text-sm"
            >
              <Plus aria-hidden="true" className="size-4" />
              <span>Create a category in the admin catalog</span>
            </Link>
          </div>
        </div>
      </section>
    );
  }

  async function saveQuestion(payload: AdminQuestionDraftCreateRequest) {
    const created = await createManagedQuestion(token!, payload);
    return created.question_id;
  }

  return (
    <AdminQuestionForm
      mode="create"
      token={token}
      categories={categories}
      onUnauthorized={handleError}
      onSubmit={saveQuestion}
    />
  );
}
