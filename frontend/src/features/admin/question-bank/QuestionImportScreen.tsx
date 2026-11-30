"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import AdminAccessDenied from "@/features/admin/dashboard/AdminAccessDenied";
import { useDemoSession } from "@/features/auth/AuthProvider";
import { ApiError } from "@/lib/api-client";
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
} from "@/lib/question-import-api";
import {
  confirmImportCatalog,
  type ImportCatalogConfirmation,
} from "@/lib/question-import-catalog-api";
import type {
  QuestionImportBatch,
  QuestionImportCommitResponse,
  QuestionImportHistoryItem,
  QuestionImportPublishResponse,
  QuestionImportRow,
} from "@/types/question-import-api.types";
import ImportCompleteStep from "./ImportCompleteStep";
import { ConfirmationDialog, PublishConfirmationDialog } from "./ImportDialogs";
import ImportPreviewStep from "./ImportPreviewStep";
import ImportSelectStep from "./ImportSelectStep";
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
} from "@/lib/import-utils";

export default function QuestionImportScreen() {
  const { token, role, ready, handleError } = useDemoSession();

  const [step, setStep] = useState<Step>("select");
  const [workbookFile, setWorkbookFile] = useState<File | null>(null);
  const [batch, setBatch] = useState<QuestionImportBatch | null>(null);
  const [rows, setRows] = useState<QuestionImportRow[]>([]);
  const [rowsTotal, setRowsTotal] = useState(0);
  const [rowFilter, setRowFilter] = useState<RowFilter>("all");
  const [page, setPage] = useState(1);
  const [missingImages, setMissingImages] = useState<string[]>([]);
  const [issueGroups, setIssueGroups] = useState<IssueGroup[]>([]);
  const [busy, setBusy] = useState(false);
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

  async function loadRows(
    batchId: string,
    nextFilter: RowFilter,
    nextPage: number,
  ) {
    if (!token) return;
    const response = await getQuestionImportRows(token, batchId, {
      row_status: nextFilter === "all" ? undefined : nextFilter,
      page: nextPage,
      page_size: importPageSize,
    });
    setRows(response.items);
    setRowsTotal(response.total);
    setRowFilter(nextFilter);
    setPage(nextPage);
  }

  async function refreshDiagnostics(batchId: string) {
    if (!token) return;
    const diagnostics = await collectDiagnostics(token, batchId);
    setMissingImages(diagnostics.missingImageNames);
    setIssueGroups(diagnostics.issueGroups);
  }

  async function loadPreview(
    nextBatch: QuestionImportBatch,
    nextFilter: RowFilter = "all",
    nextPage: number = 1,
  ) {
    await Promise.all([
      loadRows(nextBatch.id, nextFilter, nextPage),
      refreshDiagnostics(nextBatch.id),
    ]);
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
    if (!token) return;
    setBusy(true);
    clearMessages();
    setCommitResult(null);
    setPublishResult(null);
    try {
      const refreshed = await getQuestionImport(token, item.id);
      setBatch(refreshed);
      setStep("preview");
      await loadPreview(refreshed);
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function validateWorkbook() {
    if (!token || !workbookFile) return;
    setBusy(true);
    clearMessages();
    try {
      const uploaded = await uploadQuestionImport(token, workbookFile);
      setBatch(uploaded);
      setStep("preview");
      await loadPreview(uploaded);
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function addImageFiles(files: File[]) {
    if (!token || !batch || busy || files.length === 0) return;
    setBusy(true);
    clearMessages();
    try {
      let latestBatch = batch;
      for (const file of files) {
        const response = await uploadQuestionImportAsset(token, batch.id, file);
        latestBatch = response.batch;
      }
      const refreshed = await getQuestionImport(token, latestBatch.id);
      setBatch({ ...refreshed, can_import: false });
      await loadPreview(refreshed, rowFilter, 1);
      setBatch(refreshed);
      setNotice("Images uploaded and validation refreshed.");
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function revalidateCurrentImport() {
    if (!token || !batch || !canRecover) return;
    setBusy(true);
    clearMessages();
    try {
      const refreshed = await revalidateQuestionImport(token, batch.id);
      setBatch({ ...refreshed, can_import: false });
      await loadPreview(refreshed, rowFilter, 1);
      setBatch(refreshed);
      setNotice(
        refreshed.can_import
          ? "Validation refreshed. This import is ready."
          : "Validation refreshed. Some issues still need attention.",
      );
      setHistoryReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCatalogRecords(payload: ImportCatalogConfirmation) {
    if (
      !token ||
      !batch ||
      busy ||
      role !== "administrator" ||
      batch.status !== "invalid"
    ) {
      throw new ApiError(
        409,
        "The import is not available for catalog confirmation.",
      );
    }
    setBusy(true);
    clearMessages();
    try {
      const result = await confirmImportCatalog(token, batch.id, payload);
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
        await loadPreview(result.batch, "all", 1);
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
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (!token || !batch || !batch.can_import || busy) return;
    setBusy(true);
    clearMessages();
    try {
      const result = await commitQuestionImport(token, batch.id);
      setCommitResult(result);
      setPublishResult(null);
      setBatch(result.batch);
      setStep("complete");
      setHistoryReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function publishCurrentImport() {
    if (
      !token ||
      !batch ||
      batch.status !== "imported" ||
      role !== "administrator"
    ) {
      return;
    }
    setBusy(true);
    clearMessages();
    try {
      const result = await publishQuestionImport(token, batch.id);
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
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
      setPublishConfirmationOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function changeFilter(nextFilter: RowFilter) {
    if (!batch) return;
    setBusy(true);
    clearMessages();
    try {
      await loadRows(batch.id, nextFilter, 1);
    } catch (caught: unknown) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function changePage(nextPage: number) {
    if (!batch) return;
    setBusy(true);
    clearMessages();
    try {
      await loadRows(batch.id, rowFilter, nextPage);
    } catch (caught: unknown) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function handleWorkbookInput(event: ChangeEvent<HTMLInputElement>) {
    chooseWorkbook(event.target.files?.[0] ?? null);
  }

  function handleCorrectedWorkbookInput(event: ChangeEvent<HTMLInputElement>) {
    if (busy) return;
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
    if (!token || !batch || !confirmationAction) return;
    setBusy(true);
    clearMessages();
    const selectedAction = confirmationAction;
    const selectedFile = replacementFile;
    try {
      if (selectedAction === "cancel") {
        const result = await cancelQuestionImport(token, batch.id);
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
        setBatch(cancelled.batch);
      }

      const uploaded = await uploadQuestionImport(token, selectedFile);
      setWorkbookFile(selectedFile);
      setBatch(uploaded);
      setCommitResult(null);
      setStep("preview");
      setRowFilter("all");
      setPage(1);
      await loadPreview(uploaded);
      setNotice("Corrected workbook uploaded and validated.");
      setHistoryReloadKey((value) => value + 1);
      closeConfirmation();
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        handleError(caught);
        return;
      }
      setError(errorMessage(caught));
      setConfirmationAction(null);
      setReplacementFile(null);
    } finally {
      setBusy(false);
    }
  }

  function resetImport() {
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
          onUnauthorized={handleError}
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
