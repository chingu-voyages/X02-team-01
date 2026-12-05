"use client";

import { Loader2, Plus, RotateCcw } from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import { useDemoSession } from "@/features/auth/AuthProvider";
import ExamActionConfirmation from "./ExamActionConfirmation";
import { ErrorNotice } from "./ExamFeedbackAlerts";
import PracticeExamDetailsPanel from "./PracticeExamDetailsPanel";
import PracticeExamForm from "./PracticeExamForm";
import PracticeExamConfigurationConflict from "./PracticeExamConfigurationConflict";
import PracticeExamListPanel from "./PracticeExamListPanel";
import { usePracticeExamManagement } from "./usePracticeExamManagement";

export default function AdminPracticeExamsScreen() {
  const session = useDemoSession();
  return (
    <ExamManagementSession
      key={JSON.stringify([session.token, session.role, session.ready])}
      {...session}
    />
  );
}

function ExamManagementSession({
  token,
  role,
  ready,
  handleError,
}: ReturnType<typeof useDemoSession>) {
  const {
    loadState,
    loadError,
    setLoadState,
    setReloadKey,
    controlsLocked,
    showForm,
    editingExam,
    returnFocusRef,
    clearFormFeedback,
    setActionError,
    setSuccessMessage,
    setDeletionNotice,
    setShowForm,
    certifications,
    matchingCategories,
    name,
    certificationId,
    categoryId,
    questionCount,
    exactQuestionMix,
    shortAnswerCount,
    essayCount,
    formError,
    fieldErrors,
    saving,
    actionBusy,
    configurationConflict,
    reviewLatestConfiguration,
    replaceWithLatestConfiguration,
    countOnly,
    availableQuestionCount,
    exceedsAvailableQuestions,
    nameInputRef,
    countInputRef,
    certificationInputRef,
    categoryInputRef,
    formFeedbackRef,
    setName,
    setCertificationId,
    setCategoryId,
    setQuestionCount,
    setExactQuestionMix,
    setShortAnswerCount,
    setEssayCount,
    clearFieldError,
    closeForm,
    saveExam,
    exams,
    filteredExams,
    selectedExam,
    statusFilter,
    search,
    mobilePanel,
    refreshing,
    deletionNotice,
    actionError,
    listHeadingRef,
    actionErrorRef,
    refreshList,
    setSearch,
    setStatusFilter,
    selectExam,
    selectedCertification,
    selectedExamProtected,
    successMessage,
    detailsHeadingRef,
    deleteTriggerRef,
    backToList,
    openEdit,
    refreshReadiness,
    operation,
    setPending,
    requestDeletion,
    refreshAfterDeletionIssue,
    pending,
    pendingExam,
    changing,
    cancelAction,
    confirmDeletion,
    confirmPublication,
  } = usePracticeExamManagement({
    token,
    role,
    ready,
    handleError,
  });

  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }

  if (role !== "administrator") {
    return (
      <div
        role="alert"
        className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-red-50/90 p-6 text-sm font-medium text-red-900"
      >
        Administrator access is required to manage practice exams.
      </div>
    );
  }

  if (loadState === "loading") {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 text-sm text-brand-text/70"
      >
        <Loader2
          aria-hidden="true"
          className="size-4 animate-spin text-brand-primary"
        />
        <span>Loading practice exams...</span>
      </div>
    );
  }

  if (loadState === "error") {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-white p-6 shadow-2xs sm:p-8">
        <ErrorNotice
          title="Could not load practice exams"
          message={loadError}
        />
        <button
          type="button"
          onClick={() => {
            setLoadState("loading");
            setReloadKey((current) => current + 1);
          }}
          className="mt-5 inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-primary bg-white px-4 py-2 text-sm font-semibold text-brand-primary transition-colors hover:bg-brand-surface sm:w-auto"
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          <span>Retry loading exams</span>
        </button>
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6 text-brand-text">
      <PageHeader
        title="Practice exams"
        subtitle="Configure exam availability. Only published exams can be started by learners."
        primaryAction={{
          label: "New exam",
          icon: <Plus className="size-4" aria-hidden="true" />,
          disabled: controlsLocked,
          ariaExpanded: showForm && !editingExam,
          ariaControls:
            showForm && !editingExam ? "create-practice-exam" : undefined,
          onClick: (event) => {
            returnFocusRef.current = event.currentTarget;
            clearFormFeedback();
            setActionError(null);
            setSuccessMessage(null);
            setDeletionNotice("");
            setShowForm(true);
          },
        }}
      />

      {showForm && (
        <PracticeExamForm
          token={token}
          editingExam={editingExam}
          certifications={certifications}
          matchingCategories={matchingCategories}
          name={name}
          certificationId={certificationId}
          categoryId={categoryId}
          questionCount={questionCount}
          exactQuestionMix={exactQuestionMix}
          shortAnswerCount={shortAnswerCount}
          essayCount={essayCount}
          formError={formError}
          fieldErrors={fieldErrors}
          saving={saving}
          actionBusy={actionBusy || configurationConflict !== null}
          conflictNotice={configurationConflict && (
            <PracticeExamConfigurationConflict
              latest={configurationConflict.latest}
              error={configurationConflict.error}
              busy={saving}
              onReview={() => void reviewLatestConfiguration()}
              onUseLatest={replaceWithLatestConfiguration}
            />
          )}
          countOnly={countOnly}
          availableQuestionCount={availableQuestionCount}
          exceedsAvailableQuestions={exceedsAvailableQuestions}
          nameInputRef={nameInputRef}
          countInputRef={countInputRef}
          certificationInputRef={certificationInputRef}
          categoryInputRef={categoryInputRef}
          formFeedbackRef={formFeedbackRef}
          onNameChange={setName}
          onCertificationChange={setCertificationId}
          onCategoryChange={setCategoryId}
          onQuestionCountChange={setQuestionCount}
          onExactQuestionMixChange={setExactQuestionMix}
          onShortAnswerCountChange={setShortAnswerCount}
          onEssayCountChange={setEssayCount}
          onClearFieldError={clearFieldError}
          onClearFormFeedback={clearFormFeedback}
          onCancel={() => closeForm()}
          onSubmit={(event) => void saveExam(event)}
        />
      )}

      <div
        className={`${
          showForm ? "hidden xl:grid" : "grid"
        } min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.3fr)]`}
      >
        <PracticeExamListPanel
          exams={exams}
          filteredExams={filteredExams}
          selectedExamId={selectedExam?.id ?? null}
          statusFilter={statusFilter}
          search={search}
          mobilePanel={mobilePanel}
          controlsLocked={controlsLocked}
          refreshing={refreshing}
          deletionNotice={deletionNotice}
          actionError={actionError}
          listHeadingRef={listHeadingRef}
          actionErrorRef={actionErrorRef}
          onRefresh={() => void refreshList()}
          onSearchChange={setSearch}
          onStatusFilterChange={setStatusFilter}
          onSelectExam={selectExam}
        />

        <PracticeExamDetailsPanel
          selectedExam={selectedExam}
          selectedCertification={selectedCertification}
          selectedExamProtected={selectedExamProtected}
          mobilePanel={mobilePanel}
          controlsLocked={controlsLocked}
          refreshing={refreshing}
          successMessage={successMessage}
          actionError={actionError}
          detailsHeadingRef={detailsHeadingRef}
          actionErrorRef={actionErrorRef}
          deleteTriggerRef={deleteTriggerRef}
          onBackToList={backToList}
          onOpenEdit={openEdit}
          onRefreshReadiness={() => void refreshReadiness()}
          onRequestAction={(examId, action) => {
            if (controlsLocked || operation.isLocked()) return;
            const exam = exams.find((item) => item.id === examId);
            if (exam) setPending({ exam, action });
          }}
          onRequestDeletion={requestDeletion}
          onRefreshAfterDeletionIssue={refreshAfterDeletionIssue}
        />
      </div>

      {pending && pendingExam && (
        <ExamActionConfirmation
          exam={pendingExam}
          action={pending.action}
          busy={changing}
          onCancel={cancelAction}
          onConfirm={() =>
            void (pending.action === "delete"
              ? confirmDeletion()
              : confirmPublication())
          }
        />
      )}
    </section>
  );
}
