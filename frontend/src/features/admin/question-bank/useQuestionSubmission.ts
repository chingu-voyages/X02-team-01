"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api-client";
import { imageErrorMessage, questionErrorMessage, type FormErrors } from "@/lib/question-form-utils";
import type { PracticeCategory } from "@/types/category-api.types";
import type {
  AdminQuestionDetail,
  AdminQuestionDraftCreateRequest,
  AdminQuestionDraftEditRequest,
} from "@/types/admin-question-api.types";
import {
  buildQuestionDraftPayload,
  validateQuestionDraft,
  type QuestionDraftFields,
  type QuestionDraftMedia,
} from "./questionDraft";
import { saveQuestionMedia } from "./saveQuestionMedia";

type CommonProps = {
  token: string;
  categories: PracticeCategory[];
  onUnauthorized: (error: ApiError) => void;
};

type QuestionSaveReceipt = Pick<
  AdminQuestionDetail,
  | "question_id"
  | "question_version_id"
  | "last_updated"
  | "review_status"
  | "publication_status"
>;

type CreateProps = CommonProps & {
  mode: "create";
  initialQuestion?: never;
  onSubmit: (payload: AdminQuestionDraftCreateRequest) => Promise<QuestionSaveReceipt>;
};

type EditProps = CommonProps & {
  mode: "edit";
  initialQuestion: AdminQuestionDetail;
  onSubmit: (payload: AdminQuestionDraftEditRequest) => Promise<QuestionSaveReceipt>;
};

export type AdminQuestionFormProps = CreateProps | EditProps;

type SubmissionState =
  | { status: "idle" }
  | { status: "media-retry"; questionId: string }
  | { status: "media-conflict"; questionId: string }
  | { status: "conflict" }
  | { status: "complete" };

/** Owns draft persistence, media-only retries and navigation locking. */
export function useQuestionSubmission(
  props: AdminQuestionFormProps,
  draft: QuestionDraftFields,
  media: QuestionDraftMedia,
) {
  const router = useRouter();
  const { mode, categories, token, onUnauthorized } = props;
  const { categoryId } = draft;
  const { selectedImage, removeExistingImage } = media;
  const publishedRevision = mode === "edit" && props.initialQuestion.publication_status === "active";

  const [submission, setSubmission] = useState<SubmissionState>({
    status: "idle",
  });
  const submissionLock = useRef(false);
  // Persist synchronously before React renders a media retry. A stale submit
  // closure must not create or save content a second time.
  const savedReceipt = useRef<{
    questionId: string;
    editRevision: string | null;
  } | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);
  const mediaRetryQuestionId =
    submission.status === "media-retry" ? submission.questionId : null;
  const mediaConflictQuestionId =
    submission.status === "media-conflict" ? submission.questionId : null;
  const submissionComplete = submission.status === "complete";
  const revisionConflict = submission.status === "conflict";
  const contentLocked =
    saving || submissionComplete ||
    submission.status === "media-retry" || submission.status === "media-conflict";

  const selectedCategory = categories.find(
    (category) => category.id === categoryId,
  );

  const submitLabel = mediaConflictQuestionId
    ? "Draft saved — image change stopped"
    : submissionComplete
      ? "Saved"
      : mediaRetryQuestionId
        ? selectedImage
          ? "Retry Image Upload"
          : removeExistingImage
            ? "Retry Image Removal"
            : "Finish Saving"
        : publishedRevision
          ? "Save Draft Revision"
          : "Save Draft";

  async function submit() {
    if (
      submissionLock.current || submissionComplete || revisionConflict ||
      mediaConflictQuestionId
    ) return;
    setSubmitError("");

    const validationErrors = validateQuestionDraft(draft, media);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    if (!selectedCategory && mode === "create") {
      setErrors((current) => ({
        ...current,
        category: "Select a valid certification and category.",
      }));
      return;
    }

    const common = buildQuestionDraftPayload(draft);

    submissionLock.current = true;
    setSaving(true);
    let questionId: string | null = savedReceipt.current?.questionId ?? null;
    let editRevision = savedReceipt.current?.editRevision ?? null;
    let completed = false;

    try {
      if (!questionId) {
        const receipt = mode === "create"
          ? await props.onSubmit({
              ...common,
              certification_id: selectedCategory!.certification_id,
            })
          : await props.onSubmit(common);
        questionId = receipt.question_id;
        // Preserve the exact receipt; a fresh GET could adopt another user's revision.
        if (
          receipt.question_version_id && receipt.last_updated &&
          receipt.review_status && receipt.publication_status
        ) {
          editRevision = [
            receipt.question_version_id,
            receipt.last_updated,
            receipt.review_status,
            receipt.publication_status,
          ].join("|");
        }
        savedReceipt.current = { questionId, editRevision };
      }

      if (!mounted.current) return;

      try {
        if ((selectedImage || removeExistingImage) && !editRevision) {
          throw new ApiError(428, "The save response is missing its revision.");
        }
        await saveQuestionMedia(token, questionId, media, editRevision ?? "");
      } catch (mediaError: unknown) {
        if (!mounted.current) return;
        if (
          mediaError instanceof ApiError &&
          (mediaError.status === 409 || mediaError.status === 428)
        ) {
          // Content was saved; a new revision must never be adopted automatically.
          completed = true;
          setSubmission({ status: "media-conflict", questionId });
          return;
        }
        // The draft is already persisted. Retry media with the original receipt.
        setSubmission({ status: "media-retry", questionId });
        if (mediaError instanceof ApiError && mediaError.status === 401) {
          onUnauthorized(mediaError);
          return;
        }
        setSubmitError(imageErrorMessage(mediaError));
        return;
      }

      if (!mounted.current) return;
      completed = true;
      setSubmission({ status: "complete" });
      router.push(`/admin/questions/${encodeURIComponent(questionId)}`);
    } catch (error: unknown) {
      if (!mounted.current) return;
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized(error);
        return;
      }
      if (
        mode === "edit" && error instanceof ApiError &&
        (error.status === 409 || error.status === 428)
      ) {
        // Do not admit a stale retry before React renders the conflict state.
        completed = true;
        setSubmission({ status: "conflict" });
      }
      setSubmitError(questionErrorMessage(error));
    } finally {
      // Keep the form locked after success or conflict until it unmounts.
      if (!completed) submissionLock.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return {
    errors,
    setErrors,
    submitError,
    saving,
    mediaRetryQuestionId,
    mediaConflictQuestionId,
    submissionComplete,
    revisionConflict,
    contentLocked,
    submitLabel,
    submit,
  };
}
