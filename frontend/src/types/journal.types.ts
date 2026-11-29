import type { ReviewStatus } from "@/types/exam-review.types";

export type SavedQuestionState =
  | { saved: false; entry_id: null; saved_at: null }
  | { saved: true; entry_id: string; saved_at: string };

export interface SavedQuestion {
  id: string;
  attempt_id: string;
  question_version_id: string;
  position: number;
  question_count: number;
  preview: string;
  question_type: "multiple_choice" | "short_answer" | "essay";
  source_exam_name: string;
  certification_name: string;
  submitted_at: string | null;
  saved_at: string;
  status: ReviewStatus;
}

export interface SavedQuestionPage {
  items: SavedQuestion[];
  total: number;
  limit: number;
  offset: number;
}
