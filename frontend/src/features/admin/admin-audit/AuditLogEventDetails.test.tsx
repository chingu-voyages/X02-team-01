import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import AuditLogActivity from "./AuditLogActivity";
import AuditLogEventDetails from "./AuditLogEventDetails";

const event: AuditLogEvent = {
  id: "audit-event", actor_id: "actor-id", target_id: "question-id",
  action: "question.created", target_type: "question", outcome: "success",
  result_code: "completed", occurred_at: "2026-12-01T07:22:00Z",
  question_certification_name: "Computer Science", question_category_name: "Networking",
  question_current_type: "short_answer",
};
afterEach(cleanup);

describe("audit event details", () => {
  it("reveals references through a single keyboard-accessible control", async () => {
    const user = userEvent.setup();
    const filter = vi.fn();
    render(<AuditLogEventDetails event={event} onFilterActor={filter} />);
    expect(screen.queryByText("actor-id")).toBeNull();
    const toggle = screen.getByRole("button", { name: "View details" });
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("actor-id")).toBeTruthy();
    expect(screen.getByText("question-id")).toBeTruthy();
    expect(screen.getByText("Current question type: Short answer")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Filter by this actor" }));
    expect(filter).toHaveBeenCalledWith("actor-id");
    await user.click(toggle);
    expect(screen.queryByText("actor-id")).toBeNull();
  });
  it("shows no actor filter for unknown attempts", async () => {
    render(<AuditLogEventDetails event={{ ...event, actor_id: null, target_id: null }} onFilterActor={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "View details" }));
    expect(screen.queryByRole("button", { name: "Filter by this actor" })).toBeNull();
    expect(screen.getAllByText("Unavailable")).toHaveLength(2);
  });
  it("labels current context and falls back honestly", () => {
    const { rerender } = render(<AuditLogActivity event={event} />);
    expect(screen.getByText("Computer Science · Networking")).toBeTruthy();
    expect(screen.getByText("Current catalog")).toBeTruthy();
    rerender(<AuditLogActivity event={{ ...event, question_certification_name: null, question_category_name: null }} />);
    expect(screen.getByText("Question · Context unavailable")).toBeTruthy();
  });
  it("shows the affected account rather than an inferred transition", () => {
    render(<AuditLogActivity event={{ ...event, action: "account.role_changed", target_type: "account", target_account_name: "Jane Smith" }} />);
    expect(screen.getByText("Account: Jane Smith")).toBeTruthy();
    expect(screen.queryByText(/Learner to Contributor/)).toBeNull();
  });
});
