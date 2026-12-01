import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-client";
import { getAdminAuditLog } from "@/lib/admin-audit-log-api";
import type { AuditLogEvent, AuditLogPage } from "@/types/admin-audit-log.types";
import AuditLogScreen from "./AuditLogScreen";

const auth = vi.hoisted(() => ({ role: "administrator", handleError: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => ({ ready: true, token: "admin-token", role: auth.role, handleError: auth.handleError }),
}));
vi.mock("@/lib/admin-audit-log-api", () => ({
  auditPageSize: 25,
  getAdminAuditLog: vi.fn(),
}));

const event: AuditLogEvent = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  occurred_at: "2026-11-30T21:00:00Z",
  action: "question_import.committed",
  actor_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  actor_name: "Test Administrator",
  target_type: "import_batch",
  target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  outcome: "success", result_code: "completed",
};
const page: AuditLogPage = {
  items: [event], total: 1, limit: 25, offset: 0, has_more: false,
};

beforeEach(() => {
  vi.resetAllMocks();
  auth.role = "administrator";
  vi.mocked(getAdminAuditLog).mockResolvedValue(page);
});
afterEach(cleanup);

describe("administrator audit page", () => {
  it("does not request private audit data for non-admin roles", () => {
    auth.role = "contributor";
    render(<AuditLogScreen />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Administrator access/);
    expect(getAdminAuditLog).not.toHaveBeenCalled();
  });

  it("renders readable action labels, desktop headers and mobile cards", async () => {
    render(<AuditLogScreen />);
    const table = await screen.findByRole("table", { name: /Account and question activity/ });
    expect(within(table).getByRole("columnheader", { name: "When (UTC)" })).toBeTruthy();
    expect(within(table).getByText("Question import committed")).toBeTruthy();
    expect(within(table).getByText("Test Administrator")).toBeTruthy();
    const cards = screen.getByRole("list", { name: /Account and question activity/ });
    expect(within(cards).getByText("Question import committed")).toBeTruthy();
    expect(within(cards).getByText("Test Administrator")).toBeTruthy();
    expect(screen.getByText("1 event found")).toBeTruthy();
  });

  it("applies validated filters on submit and clears them", async () => {
    const user = userEvent.setup();
    render(<AuditLogScreen />);
    await screen.findByRole("table");
    const form = screen.getByRole("form", { name: "Audit log filters" });
    await user.selectOptions(within(form).getByLabelText("Outcome"), "failure");
    await user.click(within(form).getByRole("button", { name: "Apply filters" }));
    await waitFor(() => expect(getAdminAuditLog).toHaveBeenLastCalledWith(
      "admin-token", expect.objectContaining({ outcome: "failure" }), 0, expect.any(AbortSignal),
    ));
    await user.click(within(form).getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(getAdminAuditLog).toHaveBeenLastCalledWith(
      "admin-token", expect.objectContaining({ outcome: "" }), 0, expect.any(AbortSignal),
    ));
  });

  it("searches by name or email only when the form is submitted", async () => {
    const user = userEvent.setup();
    render(<AuditLogScreen />);
    await screen.findByRole("table");
    const form = screen.getByRole("form", { name: "Audit log filters" });
    await user.type(within(form).getByLabelText("Actor", { exact: true }), "person@example.test");
    expect(getAdminAuditLog).toHaveBeenCalledTimes(1);
    await user.click(within(form).getByRole("button", { name: "Apply filters" }));
    await waitFor(() => expect(getAdminAuditLog).toHaveBeenLastCalledWith(
      "admin-token", expect.objectContaining({ actor_search: "person@example.test", actor_id: "" }),
      0, expect.any(AbortSignal),
    ));
  });

  it("filters by a selected actor and focuses the actor field", async () => {
    const user = userEvent.setup();
    render(<AuditLogScreen />);
    const table = await screen.findByRole("table");
    await user.click(within(table).getByRole("button", { name: "View details" }));
    await user.click(within(table).getByRole("button", { name: "Filter by this actor" }));
    await waitFor(() => expect(getAdminAuditLog).toHaveBeenLastCalledWith(
      "admin-token", expect.objectContaining({ actor_id: event.actor_id, actor_search: "" }), 0, expect.any(AbortSignal),
    ));
    const field = screen.getByLabelText("Actor", { exact: true });
    expect(field).toHaveValue(event.actor_id);
    expect(document.activeElement).toBe(field);
  });

  it("closes event details on refresh and does not display the old row", async () => {
    const user = userEvent.setup();
    render(<AuditLogScreen />);
    const table = await screen.findByRole("table");
    await user.click(within(table).getByRole("button", { name: "View details" }));
    expect(within(table).getByText(event.actor_id!)).toBeTruthy();
    vi.mocked(getAdminAuditLog).mockResolvedValue({ ...page, items: [{ ...event, actor_id: "new-actor", actor_name: "New actor" }] });
    await user.click(screen.getByRole("button", { name: "Refresh activity" }));
    const refreshed = await screen.findByRole("table");
    expect(within(refreshed).getByText("New actor")).toBeTruthy();
    expect(within(refreshed).queryByText(event.actor_id!)).toBeNull();
    expect(within(refreshed).getByRole("button", { name: "View details" })).toHaveAttribute("aria-expanded", "false");
  });

  it("provides a clear empty state for filters", async () => {
    const user = userEvent.setup();
    vi.mocked(getAdminAuditLog).mockResolvedValue({ ...page, items: [], total: 0 });
    render(<AuditLogScreen />);
    await screen.findByText("No audit activity yet");
    await user.selectOptions(screen.getByLabelText("Outcome"), "failure");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await screen.findByText("No matching activity");
  });

  it("shows access-denied and retryable error states", async () => {
    vi.mocked(getAdminAuditLog).mockRejectedValueOnce(new ApiError(403, "Forbidden"));
    const { unmount } = render(<AuditLogScreen />);
    expect(await screen.findByText("Administrator access required")).toBeTruthy();
    unmount();
    vi.mocked(getAdminAuditLog).mockRejectedValueOnce(new ApiError(502, "Backend unavailable"))
      .mockResolvedValueOnce(page);
    const user = userEvent.setup();
    render(<AuditLogScreen />);
    await screen.findByText("Audit history unavailable");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeTruthy();
  });
});
