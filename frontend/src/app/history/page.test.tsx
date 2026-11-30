import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import HistoryPage from "./page";

const { useDemoSession } = vi.hoisted(() => ({ useDemoSession: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useDemoSession }));
vi.mock("@/features/exam-history/ExamHistoryScreen", () => ({
  default: ({ accessToken }: { accessToken: string }) => <div data-testid="history-screen" data-token={accessToken} />,
}));

beforeEach(() => {
  vi.clearAllMocks();
  useDemoSession.mockReturnValue({ ready: true, token: "test-token" });
});
afterEach(cleanup);

describe("HistoryPage", () => {
  it("passes the authenticated session to the history screen", () => {
    render(<HistoryPage />);
    expect(screen.getByTestId("history-screen").getAttribute("data-token")).toBe("test-token");
  });

  it.each([{ ready: false, token: null }, { ready: true, token: null }])("does not mount private history before authentication", (session) => {
    useDemoSession.mockReturnValue(session);
    render(<HistoryPage />);
    expect(screen.getByRole("status").textContent).toBe("Checking session...");
    expect(screen.queryByTestId("history-screen")).toBeNull();
  });
});
