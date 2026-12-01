import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadManagedQuestionImage, replaceManagedQuestionImage, removeManagedQuestionImage } from "@/features/admin/question-bank/api/admin-question-api";
import type { AdminQuestionImage } from "@/features/admin/question-bank/types/admin-question-api.types";
import type { QuestionDraftFields, QuestionDraftMedia } from "../domain/questionDraft";
import { saveQuestionMedia } from "../api/saveQuestionMedia";
import { useQuestionSubmission, type AdminQuestionFormProps } from "./useQuestionSubmission";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/features/admin/question-bank/api/admin-question-api", () => ({
  uploadManagedQuestionImage: vi.fn(),
  replaceManagedQuestionImage: vi.fn(),
  removeManagedQuestionImage: vi.fn(),
}));

const draft: QuestionDraftFields = {
  categoryId: "category", difficulty: "medium", questionText: "What is two plus two?",
  questionType: "multiple_choice", allowsMultipleAnswers: false, explanation: "Two plus two is four.",
  options: [{ id: "a", text: "4", isCorrect: true }, { id: "b", text: "5", isCorrect: false }],
  expectedAnswer: "", rubric: [], criteriaMarkdown: "",
};
const noMedia: QuestionDraftMedia = { selectedImage: null, removeExistingImage: false, imageAltText: "" };
const image: AdminQuestionImage = {
  id: "image", question_version_id: "version", position: 1,
  alt_text: "Diagram", media_type: "image/png", url: null,
};
const file = new File(["image"], "diagram.png", { type: "image/png" });
const newMedia = { ...noMedia, selectedImage: file, imageAltText: "Diagram" };

function setupProps() {
  const onSubmit = vi.fn().mockResolvedValue("question-1");
  const props: AdminQuestionFormProps = {
    mode: "create", token: "token", onUnauthorized: vi.fn(), onSubmit,
    categories: [{ id: "category", certification_id: "cert", certification_name: "Certification", name: "Category", available_question_count: 0 }],
  };
  return { props, onSubmit };
}

beforeEach(() => { vi.resetAllMocks(); });
afterEach(cleanup);

describe("useQuestionSubmission", () => {
  it("rejects concurrent saves and keeps completed submissions locked", async () => {
    const { props, onSubmit } = setupProps();
    const { result } = renderHook(() => useQuestionSubmission(props, draft, noMedia));
    await act(async () => {
      await Promise.all([result.current.submit(), result.current.submit()]);
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ certification_id: "cert" }));
    expect(result.current.submitLabel).toBe("Saved");
    expect(result.current.mediaRetryQuestionId).toBeNull();
    expect(result.current.contentLocked).toBe(true);
    await act(async () => { await result.current.submit(); });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledExactlyOnceWith("/admin/questions/question-1");
  });

  it("retries only the original question's media after failure", async () => {
    const { props, onSubmit } = setupProps();
    vi.mocked(uploadManagedQuestionImage).mockRejectedValueOnce(new Error("Upload failed"));
    const { result } = renderHook(() => useQuestionSubmission(props, draft, newMedia));
    await act(async () => { await result.current.submit(); });
    expect(result.current.mediaRetryQuestionId).toBe("question-1");
    expect(result.current.submitLabel).toBe("Retry Image Upload");
    expect(result.current.contentLocked).toBe(true);
    expect(push).not.toHaveBeenCalled();
    await act(async () => { await result.current.submit(); });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(uploadManagedQuestionImage).toHaveBeenCalledTimes(2);
    expect(uploadManagedQuestionImage).toHaveBeenLastCalledWith("token", "question-1", file, "Diagram");
    expect(result.current.submitLabel).toBe("Saved");
    expect(result.current.mediaRetryQuestionId).toBeNull();
  });

  it("does not upload or navigate after an abandoned save resolves", async () => {
    const { props, onSubmit } = setupProps();
    let resolveSave!: (id: string) => void;
    onSubmit.mockImplementationOnce(() => new Promise<string>((resolve) => { resolveSave = resolve; }));
    const { result, unmount } = renderHook(() => useQuestionSubmission(props, draft, newMedia));
    let pending!: Promise<void>;
    act(() => { pending = result.current.submit(); });
    unmount();
    await act(async () => { resolveSave("question-1"); await pending; });
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("saveQuestionMedia", () => {
  it("does not make a request when no media change is requested", async () => {
    await saveQuestionMedia("token", "question-1", noMedia);
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
    expect(replaceManagedQuestionImage).not.toHaveBeenCalled();
    expect(removeManagedQuestionImage).not.toHaveBeenCalled();
  });

  it("replaces an existing image and trims alt text", async () => {
    await saveQuestionMedia("token", "question-1", { ...newMedia, existingImage: image, imageAltText: " Diagram " });
    expect(replaceManagedQuestionImage).toHaveBeenCalledExactlyOnceWith("token", "question-1", "image", file, "Diagram");
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
  });

  it("removes an existing image without uploading another", async () => {
    await saveQuestionMedia("token", "question-1", { ...noMedia, existingImage: image, removeExistingImage: true });
    expect(removeManagedQuestionImage).toHaveBeenCalledExactlyOnceWith("token", "question-1", "image");
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
  });
});
