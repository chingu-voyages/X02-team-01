/** Frontend component -> real API client -> mocked HTTP transport.
 * This is NOT the real-backend Playwright suite or a database test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaveQuestionControl from "./SaveQuestionControl";
import AnswerJournalScreen from "./AnswerJournalScreen";
import { journalAttemptId, journalVersionId, journalEntryId, journalPage, savedState, unsavedState } from "@/lib/journal.fixture";

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: () => ({ logout }) }));
const transport = vi.fn<typeof fetch>();
beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("fetch", transport); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("answer journal HTTP/component integration", () => {
  it("saves, remounts across screens, lists the original context, and removes through authenticated HTTP", async () => {
    let saved = false;
    const statePath = `/api/v1/journal/attempts/${journalAttemptId}/questions/${journalVersionId}`;
    transport.mockImplementation(async (input, init) => {
      const path = String(input);
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer learner-token");
      expect(init?.cache).toBe("no-store");
      expect(init?.body).toBeUndefined();
      if (path === statePath && init?.method === "PUT") saved = true;
      if (path === statePath) return Response.json(saved ? savedState : unsavedState);
      if (path === `/api/v1/journal/${journalEntryId}` && init?.method === "DELETE") {
        saved = false; return new Response(null, { status: 204 });
      }
      if (path === "/api/v1/journal?limit=20&offset=0") return Response.json(saved ? journalPage : { ...journalPage, items: [], total: 0 });
      throw new Error(`Unexpected test request: ${path}`);
    });
    const user = userEvent.setup();
    const view = render(<SaveQuestionControl attemptId={journalAttemptId} questionVersionId={journalVersionId} accessToken="learner-token" />);
    await user.click(await screen.findByRole("button", { name: "Save question" }));
    await screen.findByText("Saved to your journal.");
    view.rerender(<AnswerJournalScreen accessToken="learner-token" />);
    await screen.findByRole("article");
    expect(screen.getByRole("link", { name: /Review question 1 from/ })).toHaveAttribute("href", `/exams/${journalAttemptId}/review/questions/${journalVersionId}?from=journal&journalOffset=0`);
    await user.click(screen.getByRole("button", { name: "Remove question 1 from journal" }));
    await user.click(screen.getByRole("button", { name: "Remove saved question" }));
    await screen.findByRole("heading", { name: "No saved questions yet" });
    expect(saved).toBe(false);
    expect(transport.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
    expect(transport.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);
  });
  it("does not treat a malformed successful HTTP response as a successful save", async () => {
    transport.mockImplementation(async (_, init) => Response.json(init?.method === "PUT" ? { saved: true } : unsavedState));
    render(<SaveQuestionControl attemptId={journalAttemptId} questionVersionId={journalVersionId} accessToken="token" />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Save question" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Saved to your journal.")).toBeNull();
  });
  it("renders server previews as text, not executable HTML or markdown links", async () => {
    const preview = '<img src=x onerror="alert(1)"> [link](javascript:alert(1))';
    transport.mockResolvedValue(Response.json({ ...journalPage, items: [{ ...journalPage.items[0], preview, explanation: "SHOULD NOT APPEAR" }] }));
    render(<AnswerJournalScreen accessToken="token" />);
    await screen.findByRole("heading", { name: preview });
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("SHOULD NOT APPEAR")).toBeNull();
  });
});
