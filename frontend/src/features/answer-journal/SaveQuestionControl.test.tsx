import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaveQuestionControl from "./SaveQuestionControl";
import { ApiError } from "@/shared/api/api-client";
import { getSavedQuestionState, removeJournalQuestion, saveJournalQuestion } from "@/lib/journal";
import { journalAttemptId, journalVersionId, journalOtherId, savedState, unsavedState } from "@/lib/journal.fixture";
import type { SavedQuestionState } from "@/types/journal.types";

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: () => ({ logout }) }));
vi.mock("@/lib/journal", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/journal")>(), getSavedQuestionState: vi.fn(), saveJournalQuestion: vi.fn(), removeJournalQuestion: vi.fn() }));
const load = vi.mocked(getSavedQuestionState);
const save = vi.mocked(saveJournalQuestion);
const remove = vi.mocked(removeJournalQuestion);
const show = (token = "token", versionId = journalVersionId) => <SaveQuestionControl attemptId={journalAttemptId} questionVersionId={versionId} accessToken={token} />;
beforeEach(() => { vi.resetAllMocks(); load.mockResolvedValue(unsavedState); save.mockResolvedValue(savedState); remove.mockResolvedValue(undefined); });
afterEach(cleanup);

describe("SaveQuestionControl", () => {
  it("loads before offering an action, then saves and removes without editing the answer", async () => {
    const user = userEvent.setup();
    render(show());
    expect(screen.getByRole("button", { name: "Checking saved status" })).toBeDisabled();
    await user.click(await screen.findByRole("button", { name: "Save question" }));
    expect(await screen.findByText("Saved to your journal.")).toBeTruthy();
    expect(save).toHaveBeenCalledWith(journalAttemptId, journalVersionId, "token", expect.any(AbortSignal));
    await user.click(screen.getByRole("button", { name: "Remove saved question" }));
    await screen.findByRole("button", { name: "Save question" });
    expect(screen.getByRole("status").textContent).toContain("Your exam and score are unchanged");
    expect(remove).toHaveBeenCalledWith(journalAttemptId, journalVersionId, "token", expect.any(AbortSignal));
    expect(screen.getByRole("link", { name: "Open journal" })).toHaveAttribute("href", "/journal");
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("restores a previously saved entry without writing during mount", async () => {
    load.mockResolvedValue(savedState); render(show());
    await screen.findByRole("button", { name: "Remove saved question" });
    expect(save).not.toHaveBeenCalled(); expect(remove).not.toHaveBeenCalled();
  });
  it("locks rapid repeat clicks until the server confirms a save", async () => {
    let resolve!: (value: SavedQuestionState) => void;
    save.mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(show()); const user = userEvent.setup();
    await user.dblClick(await screen.findByRole("button", { name: "Save question" }));
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    await act(async () => resolve(savedState));
    await screen.findByRole("button", { name: "Remove saved question" });
  });
  it("checks status after a lost save response instead of blindly writing again", async () => {
    const user = userEvent.setup();
    save.mockRejectedValue(new Error("network"));
    load.mockResolvedValueOnce(unsavedState).mockResolvedValueOnce(savedState);
    render(show()); await user.click(await screen.findByRole("button", { name: "Save question" }));
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Save question" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Check saved status" }));
    await screen.findByRole("button", { name: "Remove saved question" });
    expect(save).toHaveBeenCalledTimes(1); expect(load).toHaveBeenCalledTimes(2);
  });
  it("checks status after uncertain removal without claiming success", async () => {
    load.mockResolvedValue(savedState); remove.mockRejectedValue(new Error("offline"));
    render(show()); await userEvent.setup().click(await screen.findByRole("button", { name: "Remove saved question" }));
    await screen.findByRole("alert");
    expect(screen.queryByText(/Removed from your journal/)).toBeNull();
    expect(screen.getByRole("button", { name: "Check saved status" })).toBeTruthy();
  });
  it.each([403, 404, 409, 422])("shows no write controls for rejected HTTP %s", async (code) => {
    load.mockRejectedValue(new ApiError(code, "PRIVATE ANSWER")); render(show());
    await screen.findByRole("alert");
    expect(screen.queryByText("PRIVATE ANSWER")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
  it("retries an initial read failure", async () => {
    load.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(unsavedState);
    render(show()); await userEvent.setup().click(await screen.findByRole("button", { name: "Check saved status" }));
    await screen.findByRole("button", { name: "Save question" });
  });
  it("clears an expired session", async () => {
    load.mockRejectedValue(new ApiError(401, "expired")); render(show());
    await waitFor(() => expect(logout).toHaveBeenCalledOnce());
  });
  it("supports keyboard save", async () => {
    render(show()); const button = await screen.findByRole("button", { name: "Save question" });
    button.focus(); await userEvent.setup().keyboard("{Enter}");
    await screen.findByRole("button", { name: "Remove saved question" });
    expect(save).toHaveBeenCalledOnce();
  });
  it("hides the previous account's state immediately on token change", async () => {
    load.mockResolvedValueOnce(savedState).mockImplementationOnce(() => new Promise(() => {}));
    const view = render(show()); await screen.findByRole("button", { name: "Remove saved question" });
    view.rerender(show("other-token"));
    expect(screen.queryByRole("button", { name: "Remove saved question" })).toBeNull();
    expect(screen.getByRole("button", { name: "Checking saved status" })).toBeDisabled();
    expect(load.mock.calls[0][3]?.aborted).toBe(true);
  });
  it("aborts a pending mutation and ignores its late success on question change", async () => {
    let resolve!: (value: SavedQuestionState) => void;
    save.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const view = render(show());
    await userEvent.setup().click(await screen.findByRole("button", { name: "Save question" }));
    view.rerender(show("token", journalOtherId));
    await screen.findByRole("button", { name: "Save question" });
    expect(save.mock.calls[0][3]?.aborted).toBe(true);
    await act(async () => resolve(savedState));
    expect(screen.queryByRole("button", { name: "Remove saved question" })).toBeNull();
  });
  it("does not log out a new account after an old request rejects", async () => {
    let reject!: (reason: unknown) => void;
    load.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; })).mockResolvedValueOnce(unsavedState);
    const view = render(show()); view.rerender(show("new-token"));
    await screen.findByRole("button", { name: "Save question" });
    await act(async () => reject(new ApiError(401, "old expired")));
    expect(logout).not.toHaveBeenCalled();
  });
});
