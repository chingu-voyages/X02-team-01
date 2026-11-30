"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CircleAlert, Info, Loader2 } from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import AdminQuestionImageField from "@/features/admin/question-bank/AdminQuestionImageField";
import {
  removeManagedQuestionImage,
  replaceManagedQuestionImage,
  uploadManagedQuestionImage,
} from "@/lib/admin-question-api";
import { ApiError } from "@/lib/api-client";
import type { PracticeCategory } from "@/types/category-api.types";
import type {
  AdminDifficulty,
  AdminQuestionDetail,
  AdminQuestionDraftCreateRequest,
  AdminQuestionDraftEditRequest,
  AdminQuestionType,
} from "@/types/admin-question-api.types";
import MultipleChoiceEditor from "@/features/admin/question-bank/MultipleChoiceEditor";
import QuestionDetailsSidebar from "@/features/admin/question-bank/QuestionDetailsSidebar";
import WrittenRubricEditor from "@/features/admin/question-bank/WrittenRubricEditor";
import {
  allowedImageTypes,
  type CriterionState,
  type FormErrors,
  imageErrorMessage,
  initialOptions,
  initialRubric,
  maxImageBytes,
  optionId,
  type OptionState,
  questionErrorMessage,
  shortQuestionId,
} from "@/lib/question-form-utils";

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

type AdminQuestionFormProps = CreateProps | EditProps;

type SubmissionState =
  | { status: "idle" }
  | { status: "media-retry"; questionId: string }
  | { status: "complete" };

export default function AdminQuestionForm(props: AdminQuestionFormProps) {
  const router = useRouter();
  const { mode, categories, onUnauthorized, token } = props;

  const initialQuestion = mode === "edit" ? props.initialQuestion : undefined;
  const existingImage = initialQuestion?.images?.[0];
  const publishedRevision = initialQuestion?.publication_status === "active";

  const [questionType, setQuestionType] = useState<AdminQuestionType>(
    initialQuestion?.question_type ?? "multiple_choice",
  );
  const [categoryId, setCategoryId] = useState(
    initialQuestion?.category_id ?? categories[0]?.id ?? "",
  );
  const [difficulty, setDifficulty] = useState<AdminDifficulty>(
    initialQuestion?.difficulty ?? "medium",
  );
  const [questionText, setQuestionText] = useState(
    initialQuestion?.question_text ?? "",
  );
  const [allowsMultipleAnswers, setAllowsMultipleAnswers] = useState(
    initialQuestion?.allows_multiple_answers ?? false,
  );
  const [options, setOptions] = useState<OptionState[]>(() =>
    initialOptions(initialQuestion),
  );
  const [expectedAnswer, setExpectedAnswer] = useState(
    initialQuestion?.expected_answer ?? "",
  );
  const [rubric, setRubric] = useState<CriterionState[]>(() =>
    initialRubric(initialQuestion),
  );
  const [criteriaMarkdown, setCriteriaMarkdown] = useState(
    initialQuestion?.criteria_markdown ?? "",
  );
  const [explanation, setExplanation] = useState(
    initialQuestion?.explanation ?? "",
  );
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imageAltText, setImageAltText] = useState(
    existingImage?.alt_text ?? "",
  );
  const [removeExistingImage, setRemoveExistingImage] = useState(false);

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

  const certifications = useMemo(() => {
    const grouped = new Map<
      string,
      { id: string; name: string; categories: PracticeCategory[] }
    >();

    for (const category of categories) {
      const current = grouped.get(category.certification_id);
      if (current) {
        current.categories.push(category);
      } else {
        grouped.set(category.certification_id, {
          id: category.certification_id,
          name: category.certification_name,
          categories: [category],
        });
      }
    }

    return Array.from(grouped.values());
  }, [categories]);

  const pageTitle =
    mode === "create"
      ? "Create Question"
      : `Edit Question — ${shortQuestionId(initialQuestion!.question_id)}`;

  const statusText =
    mode === "create"
      ? "Draft"
      : publishedRevision
        ? `Draft revision (v${initialQuestion!.version_number + 1})`
        : "Draft";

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

  const cancelHref =
    mode === "edit"
      ? `/admin/questions/${encodeURIComponent(initialQuestion!.question_id)}`
      : "/admin/questions";

  function updateOption(index: number, text: string) {
    setOptions((current) =>
      current.map((option, optionIndex) =>
        optionIndex === index ? { ...option, text } : option,
      ),
    );
  }

  function setCorrectOption(index: number, checked: boolean) {
    setOptions((current) =>
      current.map((option, optionIndex) => ({
        ...option,
        isCorrect: allowsMultipleAnswers
          ? optionIndex === index
            ? checked
            : option.isCorrect
          : optionIndex === index,
      })),
    );
  }

  function handleToggleMultipleAnswers(checked: boolean) {
    setAllowsMultipleAnswers(checked);
    if (!checked) {
      const firstCorrect = options.findIndex((option) => option.isCorrect);
      setOptions((current) =>
        current.map((option, index) => ({
          ...option,
          isCorrect: firstCorrect >= 0 ? index === firstCorrect : false,
        })),
      );
    }
  }

  function addOption() {
    setOptions((current) => [
      ...current,
      { id: optionId(current.length), text: "", isCorrect: false },
    ]);
  }

  function removeOption(index: number) {
    if (options.length <= 2) return;
    setOptions((current) =>
      current.filter((_, optionIndex) => optionIndex !== index),
    );
  }

  function addCriterion() {
    setRubric((current) => [
      ...current,
      { id: `criterion-${current.length + 1}`, name: "", points: "1" },
    ]);
  }

  function updateCriterion(
    id: string,
    patch: Partial<Omit<CriterionState, "id">>,
  ) {
    setRubric((current) =>
      current.map((criterion) =>
        criterion.id === id ? { ...criterion, ...patch } : criterion,
      ),
    );
  }

  function removeCriterion(id: string) {
    setRubric((current) => current.filter((criterion) => criterion.id !== id));
  }

  function chooseImage(file: File | null) {
    setErrors((current) => ({ ...current, image: undefined }));

    if (!file) {
      setSelectedImage(null);
      return;
    }

    if (!allowedImageTypes.has(file.type)) {
      setErrors((current) => ({
        ...current,
        image: "Choose a PNG, JPEG, or WebP image.",
      }));
      return;
    }

    if (file.size > maxImageBytes) {
      setErrors((current) => ({
        ...current,
        image: "Question images must be 5 MB or smaller.",
      }));
      return;
    }

    setSelectedImage(file);
    setRemoveExistingImage(false);
  }

  function validate(): boolean {
    const nextErrors: FormErrors = {};

    if (!categoryId) {
      nextErrors.category = "Select a certification and category.";
    }

    if (!questionText.trim()) {
      nextErrors.questionText = "Question text is required.";
    }

    if (!explanation.trim()) {
      nextErrors.explanation = "Explanation / feedback is required.";
    }

    if (questionType === "multiple_choice") {
      const filledOptions = options.filter((option) => option.text.trim());
      const correctOptions = filledOptions.filter((option) => option.isCorrect);

      if (filledOptions.length < 2) {
        nextErrors.options = "Enter at least two answer options.";
      } else if (correctOptions.length === 0) {
        nextErrors.options = "Select at least one correct answer.";
      } else if (!allowsMultipleAnswers && correctOptions.length !== 1) {
        nextErrors.options =
          "Single-select questions require exactly one correct answer.";
      }
    } else {
      if (!expectedAnswer.trim()) {
        nextErrors.expectedAnswer =
          "Expected answer is required for written questions.";
      }

      const filledCriteria = rubric.filter((criterion) =>
        criterion.name.trim(),
      );

      if (filledCriteria.length === 0) {
        nextErrors.rubric = "Add at least one scoring criterion.";
      } else if (
        filledCriteria.some(
          (criterion) =>
            !Number.isInteger(Number(criterion.points)) ||
            Number(criterion.points) < 1,
        )
      ) {
        nextErrors.rubric = "Criterion points must be whole positive numbers.";
      }
    }

    const finalImageExists = Boolean(
      selectedImage || (existingImage && !removeExistingImage),
    );

    if (finalImageExists && !imageAltText.trim()) {
      nextErrors.image = "Alt text is required when a question has an image.";
    }

    if (
      existingImage &&
      !selectedImage &&
      !removeExistingImage &&
      imageAltText.trim() !== existingImage.alt_text
    ) {
      nextErrors.image = "Choose a replacement image to update its alt text.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function saveMedia(questionId: string) {
    if (removeExistingImage && existingImage) {
      await removeManagedQuestionImage(token, questionId, existingImage.id);
      return;
    }

    if (!selectedImage) return;

    if (existingImage) {
      await replaceManagedQuestionImage(
        token,
        questionId,
        existingImage.id,
        selectedImage,
        imageAltText.trim(),
      );
      return;
    }

    await uploadManagedQuestionImage(
      token,
      questionId,
      selectedImage,
      imageAltText.trim(),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionLock.current || submissionComplete) return;
    setSubmitError("");

    if (!validate()) return;

    if (!selectedCategory && mode === "create") {
      setErrors((current) => ({
        ...current,
        category: "Select a valid certification and category.",
      }));
      return;
    }

    const answerOptions =
      questionType === "multiple_choice"
        ? options
            .filter((option) => option.text.trim())
            .map((option) => ({
              option_text: option.text.trim(),
              is_correct: option.isCorrect,
            }))
        : [];

    const common = {
      category_id: categoryId || null,
      difficulty,
      question_text: questionText.trim(),
      question_type: questionType,
      allows_multiple_answers:
        questionType === "multiple_choice" ? allowsMultipleAnswers : false,
      explanation: explanation.trim() || null,
      options: answerOptions,
      expected_answer:
        questionType === "multiple_choice" ? null : expectedAnswer.trim(),
      max_points:
        questionType === "multiple_choice"
          ? null
          : rubric
              .filter((criterion) => criterion.name.trim())
              .reduce(
                (total, criterion) => total + Number(criterion.points),
                0,
              ),
      rubric:
        questionType === "multiple_choice"
          ? null
          : rubric
              .filter((criterion) => criterion.name.trim())
              .map((criterion) => ({
                name: criterion.name.trim(),
                points: Number(criterion.points),
              })),
      criteria_markdown:
        questionType === "multiple_choice"
          ? null
          : criteriaMarkdown.trim() || null,
    } satisfies AdminQuestionDraftEditRequest;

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
        await saveMedia(questionId);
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

  const backAction = (
    <Link
      href={cancelHref}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text shadow-2xs transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
    >
      <ArrowLeft aria-hidden="true" className="size-4 text-brand-primary" />
      <span>
        {mode === "edit" ? "Back to Question" : "Back to Question Bank"}
      </span>
    </Link>
  );

  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6">
      <PageHeader
        stepLabel="Admin Console · Question Management"
        title={pageTitle}
        subtitle={
          mode === "create"
            ? "Create a new question. Newly saved content remains a Draft."
            : publishedRevision
              ? "Changes to a published question create a new draft revision."
              : "Update this permitted Draft question. Saved changes remain unpublished."
        }
        action={backAction}
      />

      {publishedRevision && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-brand-secondary bg-brand-surface px-4 py-3.5 text-sm text-brand-text">
          <Info
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-brand-primary"
          />
          <p>
            Live version v{initialQuestion!.version_number} remains available;
            saving creates draft revision v{initialQuestion!.version_number + 1}
            .
          </p>
        </div>
      )}

      {mediaRetryQuestionId && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-brand-accent/40 bg-brand-accent-tint/75 px-4 py-3.5 text-sm text-amber-950">
          <Info
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-amber-900"
          />
          <p className="font-medium">
            The question draft has already been saved. Retry the image operation
            without creating another question.
          </p>
        </div>
      )}

      {Object.keys(errors).length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3.5 text-sm text-red-900"
        >
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-red-600"
          />
          <p className="font-medium">
            Review required fields, answer configuration, and image details
            before saving.
          </p>
        </div>
      )}

      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-5"
      >
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,0.85fr)]">
          {/* Primary Editor Card */}
          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-2xs sm:p-6">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
                <span>Question type *</span>
                <select
                  value={questionType}
                  disabled={contentLocked}
                  onChange={(event) => {
                    const value = event.target.value as AdminQuestionType;
                    setQuestionType(value);
                    if (value === "short_answer" || value === "essay") {
                      setAllowsMultipleAnswers(false);
                      if (!rubric.some((criterion) => criterion.name.trim())) {
                        setRubric(initialRubric());
                      }
                    }
                  }}
                  className="mt-1.5 min-h-11 w-full cursor-pointer rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-brand-surface/70 sm:text-sm"
                >
                  <option value="multiple_choice">Multiple Choice (MCQ)</option>
                  <option value="short_answer">Short Answer</option>
                  <option value="essay">Essay</option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-brand-text/80 sm:text-sm">
                <span>Certification / Category *</span>
                <select
                  value={categoryId}
                  disabled={publishedRevision || contentLocked}
                  onChange={(event) => setCategoryId(event.target.value)}
                  className="mt-1.5 min-h-11 w-full cursor-pointer rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-brand-surface/70 sm:text-sm"
                >
                  <option value="">Select category</option>

                  {certifications.map((certification) => (
                    <optgroup key={certification.id} label={certification.name}>
                      {certification.categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                {errors.category && (
                  <span className="mt-1.5 block text-xs font-medium text-red-700">
                    {errors.category}
                  </span>
                )}
              </label>
            </div>

            <label className="mt-5 block text-xs font-semibold text-brand-text/80 sm:text-sm">
              <span>Question prompt *</span>
              <textarea
                value={questionText}
                disabled={contentLocked}
                onChange={(event) => setQuestionText(event.target.value)}
                placeholder="Enter the question text..."
                rows={4}
                className="mt-1.5 w-full resize-y rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2.5 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:bg-brand-surface/70 sm:text-sm"
              />

              {errors.questionText && (
                <span className="mt-1.5 block text-xs font-medium text-red-700">
                  {errors.questionText}
                </span>
              )}
            </label>

            <AdminQuestionImageField
              existingImage={existingImage}
              selectedFile={selectedImage}
              altText={imageAltText}
              removeExisting={removeExistingImage}
              disabled={saving || submissionComplete}
              error={errors.image}
              onFileChange={chooseImage}
              onAltTextChange={setImageAltText}
              onRemoveExisting={() => {
                setRemoveExistingImage(true);
                setSelectedImage(null);
                setErrors((current) => ({ ...current, image: undefined }));
              }}
              onRestoreExisting={() => {
                setRemoveExistingImage(false);
                setImageAltText(existingImage?.alt_text ?? "");
              }}
            />

            {questionType === "multiple_choice" ? (
              <MultipleChoiceEditor
                options={options}
                allowsMultipleAnswers={allowsMultipleAnswers}
                disabled={contentLocked}
                error={errors.options}
                onToggleMultiple={handleToggleMultipleAnswers}
                onSetCorrectOption={setCorrectOption}
                onUpdateOption={updateOption}
                onAddOption={addOption}
                onRemoveOption={removeOption}
              />
            ) : (
              <WrittenRubricEditor
                questionType={questionType}
                expectedAnswer={expectedAnswer}
                rubric={rubric}
                criteriaMarkdown={criteriaMarkdown}
                disabled={contentLocked}
                expectedAnswerError={errors.expectedAnswer}
                rubricError={errors.rubric}
                onExpectedAnswerChange={setExpectedAnswer}
                onAddCriterion={addCriterion}
                onUpdateCriterion={updateCriterion}
                onRemoveCriterion={removeCriterion}
                onCriteriaMarkdownChange={setCriteriaMarkdown}
              />
            )}

            <label className="mt-5 block border-t border-brand-border pt-5 text-xs font-semibold text-brand-text/80 sm:text-sm">
              <span>Explanation / feedback *</span>
              <textarea
                value={explanation}
                disabled={contentLocked}
                onChange={(event) => setExplanation(event.target.value)}
                placeholder="Explain why the correct answer is correct..."
                rows={4}
                className="mt-1.5 w-full resize-y rounded-xl border border-brand-border bg-brand-surface/35 px-3.5 py-2.5 text-base font-normal text-brand-text transition-colors focus:bg-white focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:bg-brand-surface/70 sm:text-sm"
              />

              {errors.explanation && (
                <span className="mt-1.5 block text-xs font-medium text-red-700">
                  {errors.explanation}
                </span>
              )}
            </label>

            <p className="mt-4 text-xs leading-5 text-brand-text/65">
              Saved drafts are not published to learners. Question images are
              stored in Cloudflare R2 and remain associated with the question
              version.
            </p>
          </div>

          {/* Right-hand Metadata Sidebar */}
          <QuestionDetailsSidebar
            statusText={statusText}
            difficulty={difficulty}
            disabled={publishedRevision || contentLocked}
            publishedRevision={publishedRevision}
            versionNumber={initialQuestion?.version_number}
            onDifficultyChange={setDifficulty}
          />
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 p-4 text-sm text-red-900"
          >
            <CircleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-red-600"
            />
            <p className="font-medium">{submitError}</p>
          </div>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            href={cancelHref}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-border bg-white px-5 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:border-brand-primary/60 hover:bg-brand-surface"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={saving || submissionComplete || categories.length === 0}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-7 py-2.5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-brand-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            )}
            <span>{saving ? "Saving..." : submitLabel}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
