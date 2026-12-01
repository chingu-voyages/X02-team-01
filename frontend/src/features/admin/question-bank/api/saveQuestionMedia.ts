import {
  removeManagedQuestionImage,
  replaceManagedQuestionImage,
  uploadManagedQuestionImage,
} from "@/features/admin/question-bank/api/admin-question-api";
import type { QuestionDraftMedia } from "../domain/questionDraft";

/** Apply only the media change for an already-persisted question draft. */
export async function saveQuestionMedia(
  token: string,
  questionId: string,
  media: QuestionDraftMedia,
): Promise<void> {
  const { removeExistingImage, existingImage, selectedImage, imageAltText } = media;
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
