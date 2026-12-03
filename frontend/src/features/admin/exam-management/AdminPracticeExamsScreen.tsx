"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Loader2, Plus, RotateCcw } from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import { useDemoSession } from "@/features/auth/AuthProvider";
import {
  getAdminCategories,
  getAdminCertifications,
} from "@/lib/admin-catalog-api";
import {
  createAdminPracticeExam,
  deleteAdminPracticeExam,
  getAdminPracticeExam,
  getAdminPracticeExams,
  practiceExamNotReadyDetail,
  setAdminPracticeExamPublication,
  updateAdminPracticeExam,
} from "@/lib/admin-practice-exam-api";
import { ApiError } from "@/lib/api-client";
import { useAdminOperation } from "@/hooks/useAdminOperation";
import { validateQuestionMix } from "@/lib/exam-question-mix";
import type {
  AdminCategory,
  AdminCertification,
} from "@/types/admin-catalog-api.types";
import type { AdminPracticeExam } from "@/types/admin-practice-exam-api.types";
import ExamActionConfirmation from "./ExamActionConfirmation";
import { ErrorNotice } from "./ExamFeedbackAlerts";
import PracticeExamDetailsPanel from "./PracticeExamDetailsPanel";
import PracticeExamForm from "./PracticeExamForm";
import PracticeExamConfigurationConflict from "./PracticeExamConfigurationConflict";
import PracticeExamListPanel from "./PracticeExamListPanel";
import {
  errorMessage,
  fieldMessages,
  fieldOrder,
  validationErrors,
  type ActionProblem,
  type ExamAction,
  type FieldErrors,
  type FieldKey,
  type LoadState,
  type StatusFilter,
} from "@/lib/exam-management-utils";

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
  token, role, ready, handleError,
}: ReturnType<typeof useDemoSession>) {
  const operation = useAdminOperation();
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [exams, setExams] = useState<AdminPracticeExam[]>([]);
  const examListRevisionRef = useRef(0);

  const [certifications, setCertifications] = useState<AdminCertification[]>(
    [],
  );
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<ActionProblem | null>(null);
  const [mobilePanel, setMobilePanel] = useState<"list" | "details">("list");

  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const actionErrorRef = useRef<HTMLDivElement>(null);
  const mobileFocusRef = useRef<"list" | "details" | null>(null);

  const [successMessage, setSuccessMessage] = useState<{
    examId: string;
    message: string;
  } | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingExam, setEditingExam] = useState<AdminPracticeExam | null>(
    null,
  );
  const nameInputRef = useRef<HTMLInputElement>(null);
  const countInputRef = useRef<HTMLInputElement>(null);
  const certificationInputRef = useRef<HTMLSelectElement>(null);
  const categoryInputRef = useRef<HTMLSelectElement>(null);
  const formFeedbackRef = useRef<HTMLDivElement>(null);
  const focusProblemRef = useRef<"fields" | "form" | null>(null);
  const returnFocusRef = useRef<HTMLButtonElement>(null);
  const detailsHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterFormRef = useRef<"trigger" | "details" | null>(null);

  const [name, setName] = useState("");
  const [certificationId, setCertificationId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [questionCount, setQuestionCount] = useState("10");
  const [exactQuestionMix, setExactQuestionMix] = useState(true);
  const [shortAnswerCount, setShortAnswerCount] = useState("0");
  const [essayCount, setEssayCount] = useState("0");
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [configurationConflict, setConfigurationConflict] = useState<{
    latest: AdminPracticeExam | null;
    error: string;
  } | null>(null);

  const [pending, setPending] = useState<{
    exam: AdminPracticeExam;
    action: ExamAction;
  } | null>(null);
  const [changing, setChanging] = useState(false);
  const [protectedExams, setProtectedExams] = useState<Record<string, boolean>>(
    {},
  );
  const [deletionNotice, setDeletionNotice] = useState("");
  const deleteRequestRef = useRef(false);
  const deleteTriggerRef = useRef<HTMLButtonElement>(null);
  const deletionFocusRef = useRef<"list" | "trigger" | null>(null);

  const actionBusy = saving || refreshing || changing || pending !== null;
  const controlsLocked = showForm || actionBusy;
  const countOnly = editingExam?.status === "unpublished";

  const availableQuestionCount =
    editingExam &&
    editingExam.certification_id === certificationId &&
    editingExam.category_id === categoryId
      ? editingExam.readiness.eligible_question_count
      : null;

  const exceedsAvailableQuestions =
    availableQuestionCount !== null &&
    /^\d+$/.test(questionCount) &&
    Number(questionCount) <= 100 &&
    Number(questionCount) > availableQuestionCount;

  useEffect(() => {
    if (actionError && !actionBusy && !showForm) {
      actionErrorRef.current?.focus();
    }
  }, [actionError, actionBusy, showForm]);

  useEffect(() => {
    if (!showForm || saving || !focusProblemRef.current) return;
    const target = focusProblemRef.current;
    focusProblemRef.current = null;
    if (target === "fields") {
      const refs = {
        name: nameInputRef,
        certification: certificationInputRef,
        category: categoryInputRef,
        questionCount: countInputRef,
      };
      for (const field of fieldOrder) {
        const input = refs[field].current;
        if (fieldErrors[field] && input && !input.disabled) {
          input.focus();
          return;
        }
      }
    }
    formFeedbackRef.current?.focus();
  }, [showForm, saving, fieldErrors, formError, configurationConflict]);

  useEffect(() => {
    if (showForm) {
      (countOnly ? countInputRef : nameInputRef).current?.focus();
    }
  }, [showForm, countOnly]);

  useEffect(() => {
    if (showForm || actionBusy || !focusAfterFormRef.current) return;
    const destination = focusAfterFormRef.current;
    focusAfterFormRef.current = null;
    if (destination === "trigger" && returnFocusRef.current?.isConnected) {
      returnFocusRef.current.focus();
    } else {
      detailsHeadingRef.current?.focus();
    }
    returnFocusRef.current = null;
  }, [showForm, actionBusy]);

  useEffect(() => {
    if (!ready || !token || role !== "administrator") return;
    let cancelled = false;
    const revision = ++examListRevisionRef.current;

    Promise.all([
      getAdminPracticeExams(token),
      getAdminCertifications(token),
      getAdminCategories(token),
    ])
      .then(([allExams, allCertifications, allCategories]) => {
        if (cancelled || revision !== examListRevisionRef.current) return;
        setExams(allExams);
        setCertifications(allCertifications);
        setCategories(allCategories);
        setCertificationId(
          (current) => current || allCertifications[0]?.id || "",
        );
        setSelectedId((current) =>
          current && allExams.some((exam) => exam.id === current)
            ? current
            : (allExams[0]?.id ?? null),
        );
        setLoadError("");
        setLoadState("ready");
      })
      .catch((error: unknown) => {
        if (cancelled || revision !== examListRevisionRef.current) return;
        if (error instanceof ApiError && error.status === 401) {
          handleError(error);
          return;
        }
        setLoadError(errorMessage(error, "Unable to load practice exams."));
        setLoadState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [ready, token, role, handleError, reloadKey]);

  const matchingCategories = useMemo(
    () =>
      categories.filter(
        (category) => category.certification_id === certificationId,
      ),
    [categories, certificationId],
  );

  const filteredExams = useMemo(() => {
    const term = search.trim().toLowerCase();
    return exams.filter((exam) => {
      if (statusFilter !== "all" && exam.status !== statusFilter) return false;
      return (
        !term ||
        [exam.name, exam.certification_name, exam.category_name].some((value) =>
          value.toLowerCase().includes(term),
        )
      );
    });
  }, [exams, search, statusFilter]);

  const selectedExam =
    filteredExams.find((exam) => exam.id === selectedId) ??
    filteredExams[0] ??
    null;

  const selectedCertification = certifications.find(
    (certification) => certification.id === selectedExam?.certification_id,
  );

  const pendingExam = pending?.exam ?? null;

  const selectedExamProtected = selectedExam
    ? Boolean(protectedExams[selectedExam.id])
    : false;

  useEffect(() => {
    if (actionBusy || !deletionFocusRef.current) return;
    const destination = deletionFocusRef.current;
    deletionFocusRef.current = null;
    if (destination === "list") listHeadingRef.current?.focus();
    else deleteTriggerRef.current?.focus();
  }, [actionBusy]);

  useEffect(() => {
    if (showForm || !mobileFocusRef.current) return;
    const destination = mobileFocusRef.current;
    mobileFocusRef.current = null;
    (destination === "list"
      ? listHeadingRef
      : detailsHeadingRef
    ).current?.focus();
  }, [mobilePanel, selectedExam?.id, showForm]);

  function selectExam(examId: string) {
    if (controlsLocked) return;
    if (window.matchMedia?.("(width < 80rem)").matches) {
      mobileFocusRef.current = "details";
    }
    setMobilePanel("details");
    setSelectedId(examId);
    setActionError(null);
    setSuccessMessage(null);
    setDeletionNotice("");
  }

  function backToList() {
    mobileFocusRef.current = "list";
    setMobilePanel("list");
    setActionError(null);
  }

  function clearFieldError(...fields: FieldKey[]) {
    setFieldErrors((current) => {
      if (!fields.some((field) => current[field])) return current;
      const next = { ...current };
      for (const field of fields) delete next[field];
      return next;
    });
  }

  function clearFormFeedback() {
    setFormError("");
    setFieldErrors({});
    focusProblemRef.current = null;
  }

  function showFieldErrors(errors: FieldErrors) {
    focusProblemRef.current = "fields";
    setFieldErrors(errors);
    setFormError("");
  }

  function upsertExam(exam: AdminPracticeExam) {
    examListRevisionRef.current += 1;
    setExams((existing) => {
      const found = existing.some((item) => item.id === exam.id);
      return found
        ? existing.map((item) => (item.id === exam.id ? exam : item))
        : [exam, ...existing];
    });
  }

  async function refreshList() {
    if (!token || controlsLocked || !operation.begin()) return;
    const revision = ++examListRevisionRef.current;
    setRefreshing(true);
    setSuccessMessage(null);
    setActionError(null);
    setDeletionNotice("");
    try {
      const results = await getAdminPracticeExams(token);
      if (!operation.isActive() || revision !== examListRevisionRef.current) return;
      setExams(results);
      setSelectedId((current) =>
        current && results.some((exam) => exam.id === current)
          ? current
          : (results[0]?.id ?? null),
      );
      setLoadError("");
      setLoadState("ready");
    } catch (error: unknown) {
      if (!operation.isActive() || revision !== examListRevisionRef.current) return;
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }
      setMobilePanel("list");
      setActionError({
        area: "list",
        title: "Could not refresh exams",
        message: errorMessage(error, "Unable to refresh practice exams."),
      });
    } finally {
      operation.finish();
      if (operation.isActive()) setRefreshing(false);
    }
  }

  function refreshAfterDeletionIssue() {
    if (controlsLocked) return;
    setMobilePanel("list");
    mobileFocusRef.current = "list";
    void refreshList();
  }

  async function refreshReadiness() {
    if (!token || !selectedExam || controlsLocked || !operation.begin()) return;
    setRefreshing(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      const updated = await getAdminPracticeExam(token, selectedExam.id);
      if (!operation.isActive()) return;
      upsertExam(updated);
    } catch (error: unknown) {
      if (!operation.isActive()) return;
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }
      setMobilePanel("details");
      setActionError({
        area: "details",
        title: "Could not check readiness",
        refreshList: actionError?.area === "details" && actionError.refreshList,
        message: errorMessage(error, "Unable to recheck publishing readiness."),
      });
    } finally {
      operation.finish();
      if (operation.isActive()) setRefreshing(false);
    }
  }

  function closeForm(focusTarget: "trigger" | "details" = "trigger") {
    focusAfterFormRef.current = focusTarget;
    setShowForm(false);
    setEditingExam(null);
    setConfigurationConflict(null);
    setName("");
    setCertificationId(certifications[0]?.id ?? "");
    setCategoryId("");
    setQuestionCount("10");
    setExactQuestionMix(true);
    setShortAnswerCount("0");
    setEssayCount("0");
    clearFormFeedback();
  }

  function loadEditorConfiguration(exam: AdminPracticeExam) {
    setEditingExam(exam);
    setConfigurationConflict(null);
    setName(exam.name);
    setCertificationId(exam.certification_id);
    setCategoryId(exam.category_id);
    setQuestionCount(
      exam.question_count === null ? "" : String(exam.question_count),
    );
    setExactQuestionMix(
      typeof exam.short_answer_count === "number" &&
        typeof exam.essay_count === "number",
    );
    setShortAnswerCount(String(exam.short_answer_count ?? 0));
    setEssayCount(String(exam.essay_count ?? 0));
    clearFormFeedback();
  }

  function openEdit(exam: AdminPracticeExam, trigger: HTMLButtonElement) {
    if (controlsLocked || exam.status === "published") return;
    returnFocusRef.current = trigger;
    loadEditorConfiguration(exam);
    setDeletionNotice("");
    setMobilePanel("details");
    setActionError(null);
    setSuccessMessage(null);
    setShowForm(true);
  }

  async function reviewLatestConfiguration() {
    if (!token || !editingExam || !configurationConflict || !operation.begin()) {
      return;
    }
    setSaving(true);
    setConfigurationConflict({ latest: null, error: "" });
    try {
      const latest = await getAdminPracticeExam(token, editingExam.id);
      if (!operation.isActive()) return;
      if (
        latest.id !== editingExam.id ||
        !/^[0-9a-f]{64}$/.test(latest.configuration_token ?? "")
      ) {
        throw new Error("Could not verify the latest saved configuration.");
      }
      upsertExam(latest);
      setConfigurationConflict({ latest, error: "" });
    } catch (error: unknown) {
      if (!operation.isActive()) return;
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }
      setConfigurationConflict({
        latest: null,
        error: errorMessage(error, "Unable to load the latest configuration."),
      });
    } finally {
      operation.finish();
      if (operation.isActive()) {
        focusProblemRef.current = "form";
        setSaving(false);
      }
    }
  }

  function replaceWithLatestConfiguration() {
    const latest = configurationConflict?.latest;
    if (!latest || saving || operation.isLocked()) return;
    if (latest.status === "published") {
      closeForm("details");
      return;
    }
    loadEditorConfiguration(latest);
    (latest.status === "unpublished" ? countInputRef : nameInputRef).current?.focus();
  }

  async function saveExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !token || role !== "administrator" || !showForm ||
      actionBusy || configurationConflict
    ) return;

    const count = Number(questionCount);
    const normalizedName =
      countOnly && editingExam ? editingExam.name : name.trim();
    const certId =
      countOnly && editingExam ? editingExam.certification_id : certificationId;
    const catId =
      countOnly && editingExam ? editingExam.category_id : categoryId;

    const errors: FieldErrors = {};
    if (!countOnly) {
      if (!normalizedName || normalizedName.length > 255) {
        errors.name = fieldMessages.name;
      }
      if (!certId || !certifications.some((item) => item.id === certId)) {
        errors.certification = fieldMessages.certification;
      }
      if (!catId || !matchingCategories.some((item) => item.id === catId)) {
        errors.category =
          certId && matchingCategories.length === 0
            ? "Create a category under Catalog before saving this exam."
            : fieldMessages.category;
      }
    }
    if (
      !/^\d+$/.test(questionCount) ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 100
    ) {
      errors.questionCount = fieldMessages.questionCount;
    }

    if (Object.keys(errors).length > 0) {
      showFieldErrors(errors);
      return;
    }

    const mix = validateQuestionMix(
      questionCount,
      shortAnswerCount,
      essayCount,
    );
    if (exactQuestionMix && !mix.counts) {
      setFieldErrors({});
      setFormError(mix.error);
      const inputId =
        mix.field === "essay" ? "exam-essay-count" : "exam-short-answer-count";
      event.currentTarget
        .querySelector<HTMLInputElement>(`#${inputId}`)
        ?.focus();
      return;
    }

    if (!operation.begin()) return;
    setSaving(true);
    clearFormFeedback();
    setActionError(null);
    setSuccessMessage(null);

    const payload = {
      name: normalizedName,
      certification_id: certId,
      category_id: catId,
      question_count: count,
      short_answer_count: exactQuestionMix ? mix.counts!.short_answer : null,
      essay_count: exactQuestionMix ? mix.counts!.essay : null,
    };

    try {
      const saved = editingExam
        ? await updateAdminPracticeExam(token, editingExam.id, {
            ...payload,
            ...(editingExam.configuration_token
              ? { expected_configuration_token: editingExam.configuration_token }
              : {}),
          })
        : await createAdminPracticeExam(token, payload);
      if (!operation.isActive()) return;
      upsertExam(saved);
      setSelectedId(saved.id);
      setStatusFilter("all");
      setSearch("");
      setMobilePanel("details");
      closeForm("details");
      setSuccessMessage({
        examId: saved.id,
        message: editingExam
          ? `Changes saved for “${saved.name}”. Review readiness before publishing.`
          : `“${saved.name}” was created as a Draft. Review readiness before publishing.`,
      });
    } catch (error: unknown) {
      if (!operation.isActive()) return;
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }
      if (
        editingExam && error instanceof ApiError && error.status === 409 &&
        error.detail !== null && typeof error.detail === "object" &&
        "code" in error.detail &&
        error.detail.code === "PRACTICE_EXAM_CONFIGURATION_CONFLICT"
      ) {
        focusProblemRef.current = "form";
        setConfigurationConflict({ latest: null, error: "" });
        return;
      }
      const nextErrors = validationErrors(error, countOnly);
      if (Object.keys(nextErrors).length > 0) {
        showFieldErrors(nextErrors);
      } else {
        focusProblemRef.current = "form";
        const message = errorMessage(
          error,
          editingExam
            ? "Unable to save practice exam changes."
            : "Unable to create the practice exam.",
        );
        setFormError(
          error instanceof ApiError &&
            (error.status === 404 || error.status === 409)
            ? `${message} Your entries are still here. If the exam or catalog changed, cancel and refresh before trying again.`
            : `${message} Your entries are still here.`,
        );
      }
    } finally {
      operation.finish();
      if (operation.isActive()) setSaving(false);
    }
  }

  async function confirmPublication() {
    if (
      !token ||
      changing ||
      saving ||
      refreshing ||
      showForm ||
      !pending ||
      !pendingExam ||
      pending.action === "delete"
    ) {
      return;
    }

    if (!operation.begin()) return;
    setChanging(true);
    setActionError(null);
    setSuccessMessage(null);
    const publish = pending.action === "publish";

    try {
      const updated = await setAdminPracticeExamPublication(
        token,
        pendingExam.id,
        publish,
        pendingExam.configuration_token,
      );
      if (!operation.isActive()) return;
      upsertExam(updated);
      setPending(null);
      setStatusFilter("all");
      setSearch("");
      setSelectedId(updated.id);
      setMobilePanel("details");
      setSuccessMessage({
        examId: updated.id,
        message: publish
          ? `“${updated.name}” is now Published and available to learners.`
          : `“${updated.name}” is now Unpublished. New attempts are blocked.`,
      });
    } catch (error: unknown) {
      if (!operation.isActive()) return;
      if (error instanceof ApiError && error.status === 401) {
        setPending(null);
        handleError(error);
        return;
      }
      setMobilePanel("details");
      if (
        error instanceof ApiError && error.status === 409 &&
        error.detail !== null && typeof error.detail === "object" &&
        "code" in error.detail &&
        error.detail.code === "PRACTICE_EXAM_CONFIGURATION_CONFLICT"
      ) {
        setActionError({
          area: "details",
          title: "This exam has changed",
          refreshList: true,
          message: "Publication was not changed. Recheck readiness or refresh the exam list, review the latest configuration, and confirm again.",
        });
        setPending(null);
        return;
      }
      const notReady =
        error instanceof ApiError
          ? practiceExamNotReadyDetail(error.detail)
          : null;
      if (notReady) {
        upsertExam({ ...pendingExam, readiness: notReady.readiness });
        setActionError({
          area: "details",
          title: "Exam cannot be published",
          message: notReady.message,
        });
        setPending(null);
      } else {
        setActionError({
          area: "details",
          title: publish
            ? "Could not publish exam"
            : "Could not unpublish exam",
          message: errorMessage(error, "Unable to change exam publication."),
        });
        setPending(null);
      }
    } finally {
      operation.finish();
      if (operation.isActive()) setChanging(false);
    }
  }

  function requestDeletion(exam: AdminPracticeExam) {
    if (
      controlsLocked ||
      role !== "administrator" ||
      exam.status === "published" ||
      protectedExams[exam.id]
    ) {
      return;
    }
    setActionError(null);
    setSuccessMessage(null);
    setDeletionNotice("");
    setPending({ exam, action: "delete" });
  }

  function cancelAction() {
    if (changing || deleteRequestRef.current || operation.isLocked()) return;
    if (pending?.action === "delete") deletionFocusRef.current = "trigger";
    setPending(null);
  }

  async function confirmDeletion() {
    if (
      !token ||
      role !== "administrator" ||
      changing ||
      saving ||
      refreshing ||
      showForm ||
      deleteRequestRef.current ||
      pending?.action !== "delete" ||
      !pendingExam
    ) {
      return;
    }

    if (pendingExam.status === "published" || protectedExams[pendingExam.id]) {
      setPending(null);
      return;
    }

    if (!operation.begin()) return;
    const target = pendingExam;
    deleteRequestRef.current = true;
    setChanging(true);
    setActionError(null);
    setSuccessMessage(null);
    setDeletionNotice("");

    try {
      await deleteAdminPracticeExam(token, target.id, target.configuration_token);
      if (!operation.isActive()) return;
      examListRevisionRef.current += 1;
      setExams((current) => current.filter((exam) => exam.id !== target.id));
      setSelectedId((current) => (current === target.id ? null : current));
      setMobilePanel("list");
      setDeletionNotice(`“${target.name}” was deleted successfully.`);
      deletionFocusRef.current = "list";
    } catch (error: unknown) {
      if (!operation.isActive()) return;
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        return;
      }
      const detail = error instanceof ApiError ? error.detail : null;
      const code =
        error instanceof ApiError &&
        error.status === 409 &&
        detail &&
        typeof detail === "object" &&
        "code" in detail
          ? detail.code
          : null;

      let problem: ActionProblem;
      if (code === "PRACTICE_EXAM_HAS_ATTEMPTS") {
        setProtectedExams((current) => ({ ...current, [target.id]: true }));
        problem = {
          area: "delete",
          examId: target.id,
          title: "Exam cannot be deleted",
          message:
            "This exam has learner attempts. Keep it unpublished to protect existing answers and results.",
        };
      } else if (code === "PRACTICE_EXAM_PUBLISHED") {
        problem = {
          area: "delete",
          examId: target.id,
          title: "Exam is published",
          message:
            "Refresh the exam list, then unpublish this exam before deleting it.",
          refreshList: true,
        };
      } else if (code === "PRACTICE_EXAM_CONFIGURATION_CONFLICT") {
        problem = {
          area: "delete",
          examId: target.id,
          title: "This exam has changed",
          message:
            "Nothing was deleted. Refresh the exam list and review the latest configuration before confirming deletion again.",
          refreshList: true,
        };
      } else if (code === "PRACTICE_EXAM_DELETE_CONFLICT") {
        problem = {
          area: "delete",
          examId: target.id,
          title: "Exam cannot be deleted",
          message:
            "This exam is linked to other records. Refresh the exam list and keep it unpublished if it has learner history.",
          refreshList: true,
        };
      } else if (error instanceof ApiError && error.status === 404) {
        problem = {
          area: "delete",
          examId: target.id,
          title: "Exam not found",
          message:
            "It may have already been removed. Refresh the exam list to see the current records.",
          refreshList: true,
        };
      } else if (error instanceof ApiError && error.status === 403) {
        problem = {
          area: "delete",
          examId: target.id,
          title: "Access denied",
          message: "Administrator access is required to delete practice exams.",
        };
      } else {
        problem = {
          area: "delete",
          examId: target.id,
          title: "Could not confirm deletion",
          message:
            "Check your connection and refresh the exam list before trying again. The current record has been kept in the list until its status can be verified.",
          refreshList: true,
        };
      }
      setMobilePanel("details");
      setActionError(problem);
    } finally {
      deleteRequestRef.current = false;
      operation.finish();
      if (operation.isActive()) {
        setPending(null);
        setChanging(false);
      }
    }
  }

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

  const newExamAction = (
    <button
      type="button"
      onClick={(event) => {
        returnFocusRef.current = event.currentTarget;
        clearFormFeedback();
        setActionError(null);
        setSuccessMessage(null);
        setDeletionNotice("");
        setShowForm(true);
      }}
      disabled={controlsLocked}
      aria-expanded={showForm && !editingExam}
      aria-controls={
        showForm && !editingExam ? "create-practice-exam" : undefined
      }
      className="inline-flex min-h-11 w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
    >
      <Plus className="size-4" aria-hidden="true" />
      <span>New exam</span>
    </button>
  );

  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6 text-brand-text">
      <PageHeader
        stepLabel="Admin Console · Exam Management"
        title="Practice exams"
        subtitle="Configure exam availability. Only published exams can be started by learners."
        action={newExamAction}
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
