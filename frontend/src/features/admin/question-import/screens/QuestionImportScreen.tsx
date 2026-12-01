"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { useImportOperation } from "../hooks/useImportOperation";
import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";

import PageHeader from "@/shared/components/layouts/PageHeader";
import AdminAccessDenied from "@/features/admin/shared/components/AdminAccessDenied";
import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/shared/api/api-client";
import {
  cancelQuestionImport,
  commitQuestionImport,
  getQuestionImport,
  getQuestionImportHistory,
  getQuestionImportRows,
  publishQuestionImport,
  revalidateQuestionImport,
  uploadQuestionImport,
  uploadQuestionImportAsset,
} from "@/features/admin/question-import/api/question-import-api";
import {
  confirmImportCatalog,
  type ImportCatalogConfirmation,
} from "@/features/admin/question-import/api/question-import-catalog-api";
import type {
  QuestionImportBatch,
  QuestionImportCommitResponse,
  QuestionImportHistoryItem,
  QuestionImportPublishResponse,
  QuestionImportRow,
} from "@/features/admin/question-import/types/question-import-api.types";
import ImportCompleteStep from "../components/ImportCompleteStep";
import { ConfirmationDialog, PublishConfirmationDialog } from "../components/ImportDialogs";
import ImportPreviewStep from "../components/ImportPreviewStep";
import ImportSelectStep from "../components/ImportSelectStep";
import {
  collectDiagnostics,
  type ConfirmationAction,
  errorMessage,
  importPageSize,
  isRecoverableStatus,
  isXlsxFile,
  type IssueGroup,
  type RowFilter,
  type Step,
} from "@/features/admin/question-import/utils/import-utils";

export default function QuestionImportScreen() {
  const session = useDemoSession();
  // A different session must never inherit another user's import batch.
  return (
    <QuestionImportWorkflow
      key={JSON.stringify([session.token, session.role, session.ready])}
      {...session}
    />
  );
}

function QuestionImportWorkflow({
  token, role, ready, handleError,
}: ReturnType<typeof useDemoSession>) {
  const [step, setStep] = useState<Step>("select");
  const [workbookFile, setWorkbookFile] = useState<File | null>(null);
  const [batch, setBatch] = useState<QuestionImportBatch | null>(null);
  const [rows, setRows] = useState<QuestionImportRow[]>([]);
  const [rowsTotal, setRowsTotal] = useState(0);
  const [rowFilter, setRowFilter] = useState<RowFilter>("all");
  const [page, setPage] = useState(1);
  const [missingImages, setMissingImages] = useState<string[]>([]);
  const [issueGroups, setIssueGroups] = useState<IssueGroup[]>([]);
  const { busy, begin, finish, isActive, isLocked } = useImportOperation();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [commitResult, setCommitResult] =
    useState<QuestionImportCommitResponse | null>(null);
  const [publishResult, setPublishResult] =
    useState<QuestionImportPublishResponse | null>(null);

  const [history, setHistory] = useState<QuestionImportHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [historyReloadKey, setHistoryReloadKey] = useState(0);

  const [confirmationAction, setConfirmationAction] =
    useState<ConfirmationAction>(null);
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [publishConfirmationOpen, setPublishConfirmationOpen] = useState(false);

  useEffect(() => {
    if (!ready || !token || role === "learner") return;
    let cancelled = false;

    getQuestionImportHistory(token, { page: 1, page_size: 8 })
      .then((response) => {
        if (cancelled) return;
        setHistory(response.items);
        setHistoryError("");
        setHistoryLoading(false);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 401) {
          handleError(caught);
          return;
        }
        setHistoryError(errorMessage(caught));
        setHistoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ready, token, role, historyReloadKey, handleError]);

  const catalogNoticeRef = useRef<HTMLDivElement>(null);
  const catalogFocusRef = useRef(false);
  useEffect(() => {
    if (notice && catalogFocusRef.current) {
      catalogFocusRef.current = false;
      catalogNoticeRef.current?.focus();
    }
  }, [notice]);

  const pageCount = Math.max(1, Math.ceil(rowsTotal / importPageSize));

  const visibleErrorCount = useMemo(
    () =>
      rows.reduce(
        (count, row) =>
          count +
          row.issues.filter((issue) => issue.severity === "error").length,
        0,
      ),
    [rows],
  );

  const canRecover = batch !== null && isRecoverableStatus(batch.status);

  function fetchRows(
    activeToken: string,
    batchId: string,
    nextFilter: RowFilter,
    nextPage: number,
  ) {
    return getQuestionImportRows(activeToken, batchId, {
      row_status: nextFilter === "all" ? undefined : nextFilter,
      page: nextPage,
      page_size: importPageSize,
    });
  }

  function applyRows(
    response: Awaited<ReturnType<typeof getQuestionImportRows>>,
    nextFilter: RowFilter,
    nextPage: number,
  ) {
    setRows(response.items);
    setRowsTotal(response.total);
    setRowFilter(nextFilter);
    setPage(nextPage);
  }

  async function loadRows(
    batchId: string,
    nextFilter: RowFilter,
    nextPage: number,
  ) {
    if (!token) return;
    const response = await fetchRows(token, batchId, nextFilter, nextPage);
    if (isActive()) applyRows(response, nextFilter, nextPage);
  }

  async function loadPreview(
    nextBatch: QuestionImportBatch,
    nextFilter: RowFilter = "all",
    nextPage: number = 1,
  ): Promise<boolean> {
    if (!token) return false;
    // Publish a coherent preview only after both requests succeed.
    const [response, diagnostics] = await Promise.all([
      fetchRows(token, nextBatch.id, nextFilter, nextPage),
      collectDiagnostics(token, nextBatch.id),
    ]);
    if (!isActive()) return false;
    applyRows(response, nextFilter, nextPage);
    setMissingImages(diagnostics.missingImageNames);
    setIssueGroups(diagnostics.issueGroups);
    return true;
  }

  async function openPreview(nextBatch: QuestionImportBatch) {
    setRows([]);
    setRowsTotal(0);
    setMissingImages([]);
    setIssueGroups([]);
    setRowFilter("all");
    setPage(1);
    setBatch({ ...nextBatch, can_import: false });
    setStep("preview");
    if (!(await loadPreview(nextBatch))) return false;
    setBatch(nextBatch);
    return true;
  }

  function clearMessages() {
    setError("");
    setNotice("");
  }

  function retryHistory() {
    setHistoryError("");
    setHistoryLoading(true);
    setHistoryReloadKey((value) => value + 1);
  }

  function chooseWorkbook(file: File | null) {
    if (isLocked()) return;
    clearMessages();
    if (!file) {
      setWorkbookFile(null);
      return;
    }
    if (!isXlsxFile(file)) {
      setWorkbookFile(null);
      setError("Choose the approved .xlsx question-bank template.");
      return;
    }
    setWorkbookFile(file);
  }

  async function openHistoryImport(item: QuestionImportHistoryItem) {
    if (!token || !begin()) return;
    clearMessages();
    setCommitResult(null);
    setPublishResult(null);
    try {
      const refreshed = await getQuestionImport(token, item.id);
      if (!isActive()) return;
      await openPreview(refreshed);
    } catch (caught: unknown) {
      if (!isActive()) return;
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      finish();
    }
  }

  async function validateWorkbook() {
    if (!token || !workbookFile || !begin()) return;
    clearMessages();
    try {
      const uploaded = await uploadQuestionImport(token, workbookFile);
      if (!isActive()) return;
      await openPreview(uploaded);
    } catch (caught: unknown) {
      if (!isActive()) return;
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      finish();
    }
  }

  async function addImageFiles(files: File[]) {
    if (!token || !batch || !canRecover || files.length === 0 || !begin()) return;
    clearMessages();
    setBatch({ ...batch, can_import: false });
    try {
      let latestBatch = batch;
      for (const file of files) {
        const response = await uploadQuestionImportAsset(token, batch.id, file);
        if (!isActive()) return;
        latestBatch = response.batch;
      }
      const refreshed = await getQuestionImport(token, latestBatch.id);
      if (!isActive()) return;
      setBatch({ ...refreshed, can_import: false });
      if (!(await loadPreview(refreshed, rowFilter, 1))) return;
      setBatch(refreshed);
      setNotice("Images uploaded and validation refreshed.");
    } catch (caught: unknown) {
      if (!isActive()) return;
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      finish();
    }
  }

  async function revalidateCurrentImport() {
    if (!token || !batch || !canRecover || !begin()) return;
    clearMessages();
    setBatch({ ...batch, can_import: false });
    try {
      const refreshed = await revalidateQuestionImport(token, batch.id);
      if (!isActive()) return;
      setBatch({ ...refreshed, can_import: false });
      if (!(await loadPreview(refreshed, rowFilter, 1))) return;
      setBatch(refreshed);
      setNotice(
        refreshed.can_import
          ? "Validation refreshed. This import is ready."
          : "Validation refreshed. Some issues still need attention.",
      );
      setHistoryReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      if (!isActive()) return;
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      finish();
    }
  }

  async function confirmCatalogRecords(payload: ImportCatalogConfirmation) {
    if (
      !token ||
      !batch ||
      role !== "administrator" ||
      batch.status !== "invalid" ||
      !begin()
    ) {
      throw new ApiError(
        409,
        "The import is not available for catalog confirmation.",
      );
    }
    clearMessages();
    try {
      const result = await confirmImportCatalog(token, batch.id, payload);
      if (!isActive()) return;
      if (result.batch.id !== batch.id) {
        throw new Error("Unexpected catalog confirmation response");
      }
      setBatch({ ...result.batch, can_import: false });
      setRows([]);
      setRowsTotal(0);
      setMissingImages([]);
      setIssueGroups([]);
      setHistoryReloadKey((value) => value + 1);
      const created =
        result.created_certification_ids.length +
        result.created_category_ids.length;
      const receipt = `Catalog records created: ${created}. All new records are unpublished.`;
      try {
        if (!(await loadPreview(result.batch, "all", 1))) return;
        setBatch(result.batch);
        catalogFocusRef.current = true;
        setNotice(
          `${receipt} ${
            result.batch.can_import
              ? "Review the validated rows before importing questions."
              : "Resolve the remaining validation issues before importing questions."
          }`,
        );
      } catch (caught: unknown) {
        if (!isActive()) return;
        setNotice(receipt);
        if (caught instanceof ApiError && caught.status === 401) {
          handleError(caught);
        } else {
          setError(
            "Catalog records were created, but the validation preview could not be refreshed. Revalidate before importing questions.",
          );
        }
      }
    } finally {
      finish();
    }
  }

  async function confirmImport() {
    if (!token || !batch || !batch.can_import || !begin()) return;
    clearMessages();
    try {
      const result = await commitQuestionImport(token, batch.id);
      if (!isActive()) return;
      setCommitResult(result);
      setPublishResult(null);
      setBatch(result.batch);
      setStep("complete");
      setHistoryReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      if (!isActive()) return;
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      finish();
    }
  }

  async function publishCurrentImport() {
    if (
      !token ||
      !batch ||
      batch.status !== "imported" ||
      role !== "administrator" ||
      !begin()
    ) {
      return;
    }
    clearMessages();
    try {
      const result = await publishQuestionImport(token, batch.id);
      if (!isActive()) return;
      setPublishResult(result);
      setBatch(result.batch);
      setPublishConfirmationOpen(false);
      setNotice(
        result.published_count > 0
          ? `${result.published_count} question${
              result.published_count === 1 ? "" : "s"
            } approved and published.`
          : `All ${result.already_published_count} question${
              result.already_published_count === 1 ? "" : "s"
            } were already approved and published.`,
      );
      setHistoryReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      if (!isActive()) return;
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
      setPublishConfirmationOpen(false);
    } finally {
      finish();
    }
  }

  async function changeRows(nextFilter: RowFilter, nextPage: number) {
    if (!token || !batch || !begin()) return;
    clearMessages();
    try {
      await loadRows(batch.id, nextFilter, nextPage);
    } catch (caught: unknown) {
      if (!isActive()) return;
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      finish();
    }
  }

  function changeFilter(nextFilter: RowFilter) {
    return changeRows(nextFilter, 1);
  }

  function changePage(nextPage: number) {
    return changeRows(rowFilter, nextPage);
  }

  function handleWorkbookInput(event: ChangeEvent<HTMLInputElement>) {
    chooseWorkbook(event.target.files?.[0] ?? null);
  }

  function handleCorrectedWorkbookInput(event: ChangeEvent<HTMLInputElement>) {
    if (isLocked()) return;
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    clearMessages();
    if (!isXlsxFile(file)) {
      setError("Choose the approved .xlsx question-bank template.");
      return;
    }
    setReplacementFile(file);
    setConfirmationAction("replace");
  }

  function handleImageInput(event: ChangeEvent<HTMLInputElement>) {
    void addImageFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function handleImageDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    void addImageFiles(Array.from(event.dataTransfer.files));
  }

  function closeConfirmation() {
    setConfirmationAction(null);
    setReplacementFile(null);
  }

  async function performConfirmedAction() {
    if (!token || !batch || !confirmationAction || !begin()) return;
    clearMessages();
    const selectedAction = confirmationAction;
    const selectedFile = replacementFile;
    try {
      if (selectedAction === "cancel") {
        const result = await cancelQuestionImport(token, batch.id);
        if (!isActive()) return;
        setBatch(result.batch);
        setMissingImages([]);
        setNotice(
          result.already_cancelled
            ? "This import was already cancelled."
            : "Import cancelled. No questions were created.",
        );
        setHistoryReloadKey((value) => value + 1);
        closeConfirmation();
        return;
      }

      if (!selectedFile) return;

      if (batch.status !== "cancelled") {
        const cancelled = await cancelQuestionImport(token, batch.id);
        if (!isActive()) return;
        setBatch(cancelled.batch);
      }

      const uploaded = await uploadQuestionImport(token, selectedFile);
      if (!isActive()) return;
      setWorkbookFile(selectedFile);
      setCommitResult(null);
      setPublishResult(null);
      if (!(await openPreview(uploaded))) return;
      setNotice("Corrected workbook uploaded and validated.");
      setHistoryReloadKey((value) => value + 1);
      closeConfirmation();
    } catch (caught: unknown) {
      if (!isActive()) return;
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
      setConfirmationAction(null);
      setReplacementFile(null);
    } finally {
      finish();
    }
  }

  function resetImport() {
    if (isLocked()) return;
    setStep("select");
    setWorkbookFile(null);
    setBatch(null);
    setRows([]);
    setRowsTotal(0);
    setMissingImages([]);
    setIssueGroups([]);
    setCommitResult(null);
    setPublishResult(null);
    setPublishConfirmationOpen(false);
    setError("");
    setNotice("");
    setRowFilter("all");
    setPage(1);
    closeConfirmation();
    setHistoryReloadKey((value) => value + 1);
  }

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

  const backAction = (
    <Link
      href="/admin/questions"
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
    >
      <ArrowLeft aria-hidden="true" className="size-4 text-brand-primary" />
      <span>Back to Question Bank</span>
    </Link>
  );

  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6 wrap-anywhere">
      <PageHeader
        stepLabel="Admin Console · Bulk Import"
        title="Import Questions"
        subtitle="Upload the approved Excel template, resolve any issues, then create the questions as pending Drafts."
        action={backAction}
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 p-4 text-sm text-red-900"
        >
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-red-600"
          />
          <p className="font-medium">{error}</p>
        </div>
      )}

      {notice && (
        <div
          ref={catalogNoticeRef}
          tabIndex={-1}
          role="status"
          className="flex scroll-mt-24 items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <CheckCircle2
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-emerald-700"
          />
          <p className="font-medium">{notice}</p>
        </div>
      )}

      {step === "select" && (
        <ImportSelectStep
          workbookFile={workbookFile}
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
          role={role}
          busy={busy}
          onWorkbookInput={handleWorkbookInput}
          onValidateWorkbook={validateWorkbook}
          onRetryHistory={retryHistory}
          onOpenHistory={openHistoryImport}
        />
      )}

      {step === "preview" && batch && (
        <ImportPreviewStep
          batch={batch}
          token={token}
          role={role}
          rows={rows}
          rowsTotal={rowsTotal}
          rowFilter={rowFilter}
          page={page}
          pageCount={pageCount}
          visibleErrorCount={visibleErrorCount}
          missingImages={missingImages}
          issueGroups={issueGroups}
          publishResult={publishResult}
          busy={busy}
          canRecover={canRecover}
          onConfirmCatalog={confirmCatalogRecords}
          onUnauthorized={(caught) => {
            if (isActive()) handleError(caught);
          }}
          onImageDrop={handleImageDrop}
          onImageInput={handleImageInput}
          onFilterChange={changeFilter}
          onPageChange={changePage}
          onImport={confirmImport}
          onOpenPublishConfirmation={() => setPublishConfirmationOpen(true)}
          onRevalidate={revalidateCurrentImport}
          onOpenCancelConfirmation={() => setConfirmationAction("cancel")}
          onCorrectedFile={handleCorrectedWorkbookInput}
          onReset={resetImport}
        />
      )}

      {step === "complete" && commitResult && (
        <ImportCompleteStep
          commitResult={commitResult}
          publishResult={publishResult}
          role={role}
          busy={busy}
          onOpenPublishConfirmation={() => setPublishConfirmationOpen(true)}
          onReset={resetImport}
        />
      )}

      {publishConfirmationOpen && batch && (
        <PublishConfirmationDialog
          count={batch.imported_rows}
          busy={busy}
          onClose={() => setPublishConfirmationOpen(false)}
          onConfirm={publishCurrentImport}
        />
      )}

      {confirmationAction && (
        <ConfirmationDialog
          action={confirmationAction}
          file={replacementFile}
          busy={busy}
          onClose={closeConfirmation}
          onConfirm={performConfirmedAction}
        />
      )}
    </section>
  );
}
