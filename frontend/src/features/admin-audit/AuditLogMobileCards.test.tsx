import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import AuditLogMobileCards from "./AuditLogMobileCards";

const event: AuditLogEvent = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  occurred_at: "2026-11-30T21:00:00Z",
  action: "question_import.committed",
  actor_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  target_type: "import_batch",
  outcome: "failure",
  result_code: "conflict",
};

afterEach(cleanup);

describe("AuditLogMobileCards", () => {
  it("has semantic actor/item labels and an explicit failure outcome", () => {
    render(<AuditLogMobileCards events={[event]} onFilterActor={vi.fn()} />);
    const list = screen.getByRole("list", { name: /Account and question activity/ });
    expect(within(list).getByText("Account unavailable")).toBeTruthy();
    expect(within(list).getByText("Question import batch")).toBeTruthy();
    expect(within(list).queryByText(event.actor_id!)).toBeNull();
    expect(within(list).getByText("Question import committed")).toBeTruthy();
    expect(within(list).getByText("Failed · Action unavailable")).toBeTruthy();
    expect(list.className).toContain("xl:hidden");
  });

  it("passes through one-click actor filtering", async () => {
    const user = userEvent.setup();
    const filter = vi.fn();
    render(<AuditLogMobileCards events={[event]} onFilterActor={filter} />);
    await user.click(screen.getByRole("button", { name: "View details" }));
    await user.click(screen.getByRole("button", { name: "Filter by this actor" }));
    expect(filter).toHaveBeenCalledWith(event.actor_id);
  });
});
