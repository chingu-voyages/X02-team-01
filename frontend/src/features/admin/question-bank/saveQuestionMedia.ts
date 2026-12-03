import {
  removeManagedQuestionImage,
  replaceManagedQuestionImage,
  uploadManagedQuestionImage,
} from "@/lib/admin-question-api";
import type { QuestionDraftMedia } from "./questionDraft";

/** Apply only the media change for an already-persisted question draft. */
export async function saveQuestionMedia(
  token: string,
  questionId: string,
  media: QuestionDraftMedia,
  editRevision: string,
): Promise<void> {
  const { removeExistingImage, existingImage, selectedImage, imageAltText } = media;
  if (removeExistingImage && existingImage) {
    await removeManagedQuestionImage(token, questionId, existingImage.id, editRevision);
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
      editRevision,
    );
    return;
  }

  await uploadManagedQuestionImage(
    token,
    questionId,
    selectedImage,
    imageAltText.trim(),
    editRevision,
  );
}
