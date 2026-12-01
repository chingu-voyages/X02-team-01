"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/shared/api/api-client";
import { imageErrorMessage, questionErrorMessage, type FormErrors } from "@/features/admin/question-bank/utils/question-form-utils";
import type { PracticeCategory } from "@/features/admin/catalog/types/category-api.types";
import type {
  AdminQuestionDetail,
  AdminQuestionDraftCreateRequest,
  AdminQuestionDraftEditRequest,
} from "@/features/admin/question-bank/types/admin-question-api.types";
import {
  buildQuestionDraftPayload,
  validateQuestionDraft,
  type QuestionDraftFields,
  type QuestionDraftMedia,
} from "../domain/questionDraft";
import { saveQuestionMedia } from "../api/saveQuestionMedia";

type CommonProps = {
  token: string;
  categories: PracticeCategory[];
  onUnauthorized: (error: ApiError) => void;
};

type CreateProps = CommonProps & {
  mode: "create";
  initialQuestion?: never;
  onSubmit: (payload: AdminQuestionDraftCreateRequest) => Promise<string>;
};

type EditProps = CommonProps & {
  mode: "edit";
  initialQuestion: AdminQuestionDetail;
  onSubmit: (payload: AdminQuestionDraftEditRequest) => Promise<string>;
};

export type AdminQuestionFormProps = CreateProps | EditProps;

type SubmissionState =
  | { status: "idle" }
  | { status: "media-retry"; questionId: string }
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
  const submissionComplete = submission.status === "complete";
  const contentLocked = saving || submission.status !== "idle";

  const selectedCategory = categories.find(
    (category) => category.id === categoryId,
  );

  const submitLabel = submissionComplete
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
    if (submissionLock.current || submissionComplete) return;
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
    let questionId: string | null = mediaRetryQuestionId;
    let completed = false;

    try {
      if (!questionId) {
        if (mode === "create") {
          questionId = await props.onSubmit({
            ...common,
            certification_id: selectedCategory!.certification_id,
          });
        } else {
          questionId = await props.onSubmit(common);
        }
      }

      if (!mounted.current) return;

      try {
        await saveQuestionMedia(token, questionId, media);
      } catch (mediaError: unknown) {
        if (!mounted.current) return;
        // The draft is already persisted. Retry only its media operation.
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
      setSubmitError(questionErrorMessage(error));
    } finally {
      // Keep the form locked after success until navigation unmounts it.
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
    submissionComplete,
    contentLocked,
    submitLabel,
    submit,
  };
}
