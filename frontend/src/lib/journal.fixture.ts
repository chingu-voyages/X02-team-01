import type { SavedQuestion, SavedQuestionPage, SavedQuestionState } from "@/types/journal.types";

export const journalAttemptId = "11111111-1111-4111-8111-111111111111";
export const journalVersionId = "22222222-2222-4222-8222-222222222222";
export const journalEntryId = "33333333-3333-4333-8333-333333333333";
export const journalOtherId = "44444444-4444-4444-8444-444444444444";
export const savedState: SavedQuestionState = { saved: true, entry_id: journalEntryId, saved_at: "2026-11-28T18:30:00+00:00" };
export const unsavedState: SavedQuestionState = { saved: false, entry_id: null, saved_at: null };
export const journalEntry: SavedQuestion = {
  id: journalEntryId, attempt_id: journalAttemptId, question_version_id: journalVersionId,
  position: 1, question_count: 2, preview: "Original question — 日本語 / مرحبا",
  question_type: "multiple_choice", source_exam_name: "Computer Science Practice",
  certification_name: "Computer Science", submitted_at: "2026-11-27T12:00:00+00:00",
  saved_at: savedState.saved_at, status: "incorrect",
};
export const journalPage: SavedQuestionPage = { items: [journalEntry], total: 1, limit: 20, offset: 0 };
