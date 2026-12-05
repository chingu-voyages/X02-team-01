"use client";

import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";
import PageHeader from "@/components/layouts/PageHeader";
import AdminAccessDenied from "@/features/admin/dashboard/AdminAccessDenied";
import { useDemoSession } from "@/features/auth/AuthProvider";
import ImportCompleteStep from "./ImportCompleteStep";
import { ConfirmationDialog, PublishConfirmationDialog } from "./ImportDialogs";
import ImportPreviewStep from "./ImportPreviewStep";
import ImportSelectStep from "./ImportSelectStep";
import { useQuestionImportWorkflow } from "./useQuestionImportWorkflow";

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
  const {
    step,
    workbookFile,
    batch,
    rows,
    rowsTotal,
    rowFilter,
    page,
    pageCount,
    visibleErrorCount,
    missingImages,
    issueGroups,
    busy,
    error,
    notice,
    commitResult,
    publishResult,
    history,
    historyLoading,
    historyError,
    confirmationAction,
    replacementFile,
    publishConfirmationOpen,
    catalogNoticeRef,
    canRecover,
    handleWorkbookInput,
    validateWorkbook,
    retryHistory,
    openHistoryImport,
    confirmCatalogRecords,
    isActive,
    handleImageDrop,
    handleImageInput,
    changeFilter,
    changePage,
    confirmImport,
    setPublishConfirmationOpen,
    revalidateCurrentImport,
    setConfirmationAction,
    handleCorrectedWorkbookInput,
    resetImport,
    publishCurrentImport,
    closeConfirmation,
    performConfirmedAction,
  } = useQuestionImportWorkflow({ token, role, ready, handleError });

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
