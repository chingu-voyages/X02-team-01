import type {
  AdminDifficulty,
  AdminQuestionDraftEditRequest,
  AdminQuestionImage,
  AdminQuestionType,
} from "@/types/admin-question-api.types";
import type {
  CriterionState,
  FormErrors,
  OptionState,
} from "@/lib/question-form-utils";

export type QuestionDraftFields = {
  categoryId: string;
  difficulty: AdminDifficulty;
  questionText: string;
  questionType: AdminQuestionType;
  allowsMultipleAnswers: boolean;
  aiAssistanceEnabled?: boolean;
  explanation: string;
  options: OptionState[];
  expectedAnswer: string;
  rubric: CriterionState[];
  criteriaMarkdown: string;
};

export type QuestionDraftMedia = {
  selectedImage: File | null;
  existingImage?: AdminQuestionImage;
  removeExistingImage: boolean;
  imageAltText: string;
};

export function validateQuestionDraft(
  draft: QuestionDraftFields,
  media: QuestionDraftMedia,
): FormErrors {
  const {
    categoryId,
    questionText,
    explanation,
    questionType,
    options,
    allowsMultipleAnswers,
    expectedAnswer,
    rubric,
  } = draft;
  const { selectedImage, existingImage, removeExistingImage, imageAltText } =
    media;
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
    if (questionType === "essay" && !expectedAnswer.trim()) {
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

  return nextErrors;
}

export function buildQuestionDraftPayload(
  draft: QuestionDraftFields,
): AdminQuestionDraftEditRequest {
  const {
    categoryId,
    difficulty,
    questionText,
    questionType,
    allowsMultipleAnswers,
    explanation,
    options,
    expectedAnswer,
    rubric,
    criteriaMarkdown,
  } = draft;
  const isMultipleChoice = questionType === "multiple_choice";
  const answerOptions = isMultipleChoice
    ? options
        .filter((option) => option.text.trim())
        .map((option) => ({
          option_text: option.text.trim(),
          is_correct: option.isCorrect,
        }))
    : [];
  const scoringRubric = isMultipleChoice
    ? null
    : rubric
        .filter((criterion) => criterion.name.trim())
        .map((criterion) => ({
          name: criterion.name.trim(),
          points: Number(criterion.points),
        }));

  return {
    category_id: categoryId || null,
    difficulty,
    question_text: questionText.trim(),
    question_type: questionType,
    allows_multiple_answers: isMultipleChoice && allowsMultipleAnswers,
    ...(questionType === "short_answer" &&
    draft.aiAssistanceEnabled !== undefined
      ? { ai_assistance_enabled: draft.aiAssistanceEnabled }
      : {}),
    explanation: explanation.trim() || null,
    options: answerOptions,
    expected_answer: isMultipleChoice ? null : expectedAnswer.trim() || null,
    max_points:
      scoringRubric?.reduce((total, criterion) => total + criterion.points, 0) ??
      null,
    rubric: scoringRubric,
    criteria_markdown: isMultipleChoice ? null : criteriaMarkdown.trim() || null,
  };
}
