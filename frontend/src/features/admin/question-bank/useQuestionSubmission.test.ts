import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { uploadManagedQuestionImage, replaceManagedQuestionImage, removeManagedQuestionImage } from "@/lib/admin-question-api";
import type { AdminQuestionImage } from "@/types/admin-question-api.types";
import type { QuestionDraftFields, QuestionDraftMedia } from "./questionDraft";
import { saveQuestionMedia } from "./saveQuestionMedia";
import { useQuestionSubmission, type AdminQuestionFormProps } from "./useQuestionSubmission";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/admin-question-api", () => ({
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

const receipt = {
  question_id: "question-1", question_version_id: "version-2",
  last_updated: "2026-11-30T00:00:00.123456Z",
  review_status: "pending" as const, publication_status: "draft" as const,
};
const revision = "version-2|2026-11-30T00:00:00.123456Z|pending|draft";

function setupProps() {
  const onSubmit = vi.fn().mockResolvedValue(receipt);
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
    expect(uploadManagedQuestionImage).toHaveBeenNthCalledWith(1, "token", "question-1", file, "Diagram", revision);
    expect(uploadManagedQuestionImage).toHaveBeenNthCalledWith(2, "token", "question-1", file, "Diagram", revision);
    expect(result.current.submitLabel).toBe("Saved");
    expect(result.current.mediaRetryQuestionId).toBeNull();
  });

  it("retains the receipt even when the original submit closure retries before rerender", async () => {
    const { props, onSubmit } = setupProps();
    vi.mocked(uploadManagedQuestionImage).mockRejectedValueOnce(new Error("Upload failed"));
    const { result } = renderHook(() => useQuestionSubmission(props, draft, newMedia));
    const originalSubmit = result.current.submit;
    await act(async () => {
      await originalSubmit();
      await originalSubmit();
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(uploadManagedQuestionImage).toHaveBeenCalledTimes(2);
    expect(uploadManagedQuestionImage).toHaveBeenLastCalledWith("token", "question-1", file, "Diagram", revision);
    expect(push).toHaveBeenCalledExactlyOnceWith("/admin/questions/question-1");
  });

  it("stops media when a save receipt does not contain a timestamp", async () => {
    const { props, onSubmit } = setupProps();
    onSubmit.mockResolvedValueOnce({ ...receipt, last_updated: "" });
    const { result } = renderHook(() => useQuestionSubmission(props, draft, newMedia));
    await act(async () => { await result.current.submit(); });
    expect(result.current.mediaConflictQuestionId).toBe("question-1");
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
    await act(async () => { await result.current.submit(); });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it.each([409, 428])("blocks a media retry after HTTP %i without saving content twice", async (status) => {
    const { props, onSubmit } = setupProps();
    vi.mocked(uploadManagedQuestionImage).mockRejectedValueOnce(new ApiError(status, "Conflict"));
    const { result } = renderHook(() => useQuestionSubmission(props, draft, newMedia));
    await act(async () => { await result.current.submit(); });
    expect(result.current.mediaConflictQuestionId).toBe("question-1");
    expect(result.current.mediaRetryQuestionId).toBeNull();
    expect(result.current.contentLocked).toBe(true);
    await act(async () => { await result.current.submit(); });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(uploadManagedQuestionImage).toHaveBeenCalledExactlyOnceWith("token", "question-1", file, "Diagram", revision);
    expect(push).not.toHaveBeenCalled();
  });

  it("does not upload or navigate after an abandoned save resolves", async () => {
    const { props, onSubmit } = setupProps();
    let resolveSave!: (value: typeof receipt) => void;
    onSubmit.mockImplementationOnce(() => new Promise<typeof receipt>((resolve) => { resolveSave = resolve; }));
    const { result, unmount } = renderHook(() => useQuestionSubmission(props, draft, newMedia));
    let pending!: Promise<void>;
    act(() => { pending = result.current.submit(); });
    unmount();
    await act(async () => { resolveSave(receipt); await pending; });
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("saveQuestionMedia", () => {
  it("does not make a request when no media change is requested", async () => {
    await saveQuestionMedia("token", "question-1", noMedia, revision);
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
    expect(replaceManagedQuestionImage).not.toHaveBeenCalled();
    expect(removeManagedQuestionImage).not.toHaveBeenCalled();
  });

  it("replaces an existing image and trims alt text", async () => {
    await saveQuestionMedia("token", "question-1", { ...newMedia, existingImage: image, imageAltText: " Diagram " }, revision);
    expect(replaceManagedQuestionImage).toHaveBeenCalledExactlyOnceWith("token", "question-1", "image", file, "Diagram", revision);
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
  });

  it("removes an existing image without uploading another", async () => {
    await saveQuestionMedia("token", "question-1", { ...noMedia, existingImage: image, removeExistingImage: true }, revision);
    expect(removeManagedQuestionImage).toHaveBeenCalledExactlyOnceWith("token", "question-1", "image", revision);
    expect(uploadManagedQuestionImage).not.toHaveBeenCalled();
  });
});
