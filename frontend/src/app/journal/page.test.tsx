import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import JournalPage from "./page";

const { session, search } = vi.hoisted(() => ({ session: vi.fn(), search: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useDemoSession: session }));
vi.mock("next/navigation", () => ({ useSearchParams: search }));
vi.mock("@/features/answer-journal/AnswerJournalScreen", () => ({
  default: ({ accessToken, initialOffset }: { accessToken: string; initialOffset: number }) => <div data-testid="journal" data-session-ready={Boolean(accessToken)} data-offset={initialOffset} />,
}));
beforeEach(() => { vi.clearAllMocks(); session.mockReturnValue({ ready: true, token: "token" }); search.mockReturnValue(new URLSearchParams()); });
afterEach(cleanup);

describe("journal page", () => {
  it("uses the existing authenticated shell without another main landmark", () => {
    render(<JournalPage />);
    expect(screen.getByTestId("journal")).toHaveAttribute("data-session-ready", "true");
    expect(screen.queryByRole("main")).toBeNull();
  });
  it.each([{ ready: false, token: null }, { ready: true, token: null }])("does not render private journal content for an incomplete session %#", (value) => {
    session.mockReturnValue(value); render(<JournalPage />);
    expect(screen.queryByTestId("journal")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Checking session");
  });
  it("restores a validated return-page offset", () => {
    search.mockReturnValue(new URLSearchParams("offset=20")); render(<JournalPage />);
    expect(screen.getByTestId("journal")).toHaveAttribute("data-offset", "20");
  });
  it.each(["-20", "21", "1000020", "https://evil.test"])("rejects untrusted offset %s", (value) => {
    search.mockReturnValue(new URLSearchParams({ offset: value })); render(<JournalPage />);
    expect(screen.getByTestId("journal")).toHaveAttribute("data-offset", "0");
  });
});
