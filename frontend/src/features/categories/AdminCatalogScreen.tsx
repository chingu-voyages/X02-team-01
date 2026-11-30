"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  AlertCircle,
  CircleAlert,
  FolderPlus,
  Loader2,
  Plus,
  RotateCcw,
} from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import { useDemoSession } from "@/features/auth/AuthProvider";
import CertificationCard from "@/features/categories/CertificationCard";
import {
  createAdminCategory,
  createAdminCertification,
  getAdminCategories,
  getAdminCertifications,
  setAdminCategoryPublication,
  setAdminCertificationPublication,
} from "@/lib/admin-catalog-api";
import { ApiError } from "@/lib/api-client";
import type {
  AdminCategory,
  AdminCategoryCreateRequest,
  AdminCertification,
  AdminCertificationCreateRequest,
} from "@/types/admin-catalog-api.types";
import CatalogGuidanceBanner from "./CatalogGuidanceBanner";
import CreateCategoryForm from "./CreateCategoryForm";
import CreateCertificationForm from "./CreateCertificationForm";

type LoadStatus = "loading" | "ready" | "error";

export default function AdminCatalogScreen() {
  const { token, ready, role, handleError } = useDemoSession();

  const [certifications, setCertifications] = useState<AdminCertification[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");

  const [showCertificationForm, setShowCertificationForm] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [defaultCategoryCertId, setDefaultCategoryCertId] = useState("");

  const [savingCertification, setSavingCertification] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [changingPublicationId, setChangingPublicationId] = useState<
    string | null
  >(null);

  const loadCatalog = useCallback(async () => {
    if (!token) return;

    try {
      const [certificationData, categoryData] = await Promise.all([
        getAdminCertifications(token),
        getAdminCategories(token),
      ]);

      setCertifications(certificationData);
      setCategories(categoryData);
      setLoadStatus("ready");
      setLoadError("");
      setDefaultCategoryCertId(
        (current) => current || certificationData[0]?.id || "",
      );
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }

      setLoadStatus("error");
      setLoadError("Unable to load the admin catalog.");
    }
  }, [handleError, token]);

  useEffect(() => {
    if (!ready || !token) return;

    let cancelled = false;

    Promise.all([getAdminCertifications(token), getAdminCategories(token)])
      .then(([certificationData, categoryData]) => {
        if (cancelled) return;

        setCertifications(certificationData);
        setCategories(categoryData);
        setLoadStatus("ready");
        setLoadError("");
        setDefaultCategoryCertId(
          (current) => current || certificationData[0]?.id || "",
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;

        if (error instanceof ApiError && error.status === 401) {
          handleError(error);
          return;
        }

        setLoadStatus("error");
        setLoadError("Unable to load the admin catalog.");
      });

    return () => {
      cancelled = true;
    };
  }, [handleError, ready, token]);

  const categoriesByCertification = useMemo(() => {
    const map = new Map<string, AdminCategory[]>();

    for (const category of categories) {
      const existing = map.get(category.certification_id) ?? [];
      existing.push(category);
      map.set(category.certification_id, existing);
    }

    return map;
  }, [categories]);

  function openCertificationForm() {
    setActionError("");
    setShowCategoryForm(false);
    setShowCertificationForm(true);
  }

  function closeCertificationForm() {
    setActionError("");
    setShowCertificationForm(false);
  }

  function openCategoryForm() {
    setActionError("");
    setShowCertificationForm(false);
    setShowCategoryForm(true);
  }

  function closeCategoryForm() {
    setActionError("");
    setShowCategoryForm(false);
  }

  function handleActionError(error: unknown, fallback: string) {
    if (error instanceof ApiError && error.status === 401) {
      handleError(error);
      return;
    }

    if (error instanceof ApiError && error.status === 403) {
      setActionError("Administrator permission is required for this action.");
      return;
    }

    if (error instanceof ApiError && error.status === 409) {
      setActionError("That name or code is already in use.");
      return;
    }

    setActionError(fallback);
  }

  async function handleCreateCertification(
    payload: AdminCertificationCreateRequest,
  ) {
    if (!token || savingCertification) return;

    setSavingCertification(true);
    setActionError("");

    try {
      await createAdminCertification(token, payload);
      setShowCertificationForm(false);
      await loadCatalog();
    } catch (error: unknown) {
      handleActionError(error, "Unable to create the certification.");
    } finally {
      setSavingCertification(false);
    }
  }

  async function handleCreateCategory(payload: AdminCategoryCreateRequest) {
    if (!token || savingCategory) return;

    setSavingCategory(true);
    setActionError("");

    try {
      await createAdminCategory(token, payload);
      setShowCategoryForm(false);
      await loadCatalog();
    } catch (error: unknown) {
      handleActionError(error, "Unable to create the category.");
    } finally {
      setSavingCategory(false);
    }
  }

  async function toggleCertification(certification: AdminCertification) {
    if (!token || changingPublicationId) return;

    setChangingPublicationId(certification.id);
    setActionError("");

    try {
      await setAdminCertificationPublication(
        token,
        certification.id,
        !certification.is_published,
      );
      await loadCatalog();
    } catch (error: unknown) {
      handleActionError(error, "Unable to change certification publication.");
    } finally {
      setChangingPublicationId(null);
    }
  }

  async function toggleCategory(category: AdminCategory) {
    if (!token || changingPublicationId) return;

    setChangingPublicationId(category.id);
    setActionError("");

    try {
      await setAdminCategoryPublication(
        token,
        category.id,
        !category.is_published,
      );
      await loadCatalog();
    } catch (error: unknown) {
      handleActionError(error, "Unable to change category publication.");
    } finally {
      setChangingPublicationId(null);
    }
  }

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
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
        <span>Loading catalog...</span>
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
              Check your permissions or network connection and try again.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setLoadStatus("loading");
            void loadCatalog();
          }}
          className="mt-5 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-brand-primary bg-white px-4 py-2 text-sm font-semibold text-brand-primary transition-colors hover:bg-brand-surface"
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const headerActions = (
    <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:flex sm:items-center">
      <button
        type="button"
        disabled={certifications.length === 0 || showCategoryForm}
        onClick={openCategoryForm}
        className="inline-flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-xs font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
      >
        <Plus aria-hidden="true" className="size-4 shrink-0 text-brand-primary" />
        <span>Category</span>
      </button>

      <button
        type="button"
        disabled={showCertificationForm}
        onClick={openCertificationForm}
        className="inline-flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
      >
        <Plus aria-hidden="true" className="size-4 shrink-0" />
        <span>Certification</span>
      </button>
    </div>
  );

  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6">
      <PageHeader
        stepLabel="Admin Console · Catalog Management"
        title="Certification & Category Catalog"
        subtitle="Create and publish certifications and categories for use in practice exams."
        action={headerActions}
      />

      {role === "administrator" && <CatalogGuidanceBanner />}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 p-4 text-sm text-red-900"
        >
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-red-600"
          />
          <p className="font-medium">{actionError}</p>
        </div>
      )}

      {showCertificationForm && (
        <CreateCertificationForm
          saving={savingCertification}
          onValidationError={setActionError}
          onSubmit={handleCreateCertification}
          onCancel={closeCertificationForm}
        />
      )}

      {showCategoryForm && (
        <CreateCategoryForm
          certifications={certifications}
          defaultCertificationId={defaultCategoryCertId}
          saving={savingCategory}
          onValidationError={setActionError}
          onSubmit={handleCreateCategory}
          onCancel={closeCategoryForm}
        />
      )}

      {certifications.length === 0 ? (
        <div className="rounded-2xl border border-brand-border bg-white p-6 shadow-2xs sm:p-8">
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-brand-border bg-brand-surface/35 px-6 py-10 text-center">
            <span
              aria-hidden="true"
              className="inline-flex size-12 items-center justify-center rounded-full bg-brand-surface text-brand-primary"
            >
              <FolderPlus className="size-5" />
            </span>

            <p className="mt-4 text-base font-bold text-brand-text">
              No certifications exist yet
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-5 text-brand-text/65 sm:text-sm">
              Create the first certification to begin building the catalog.
            </p>

            {!showCertificationForm && (
              <button
                type="button"
                onClick={openCertificationForm}
                className="mt-5 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-brand-primary px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-primary-dark sm:text-sm"
              >
                <Plus aria-hidden="true" className="size-4" />
                <span>Create First Certification</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {certifications.map((certification) => (
            <CertificationCard
              key={certification.id}
              certification={certification}
              categories={
                categoriesByCertification.get(certification.id) ?? []
              }
              changingPublicationId={changingPublicationId}
              onToggleCertification={(item) => void toggleCertification(item)}
              onToggleCategory={(item) => void toggleCategory(item)}
            />
          ))}
        </div>
      )}
    </section>
  );
}