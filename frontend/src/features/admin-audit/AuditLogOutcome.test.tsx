import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AuditLogEvent } from "@/types/admin-audit-log.types";
import AuditLogOutcome from "./AuditLogOutcome";

const event: AuditLogEvent = {
  id: "event", actor_id: "actor", target_id: "target", target_type: "question",
  action: "question.retired", occurred_at: "2026-11-30T21:00:00Z",
  outcome: "success", result_code: "unchanged",
};
afterEach(cleanup);

describe("audit outcome", () => {
  it("distinguishes unchanged attempts from completed mutations", () => {
    render(<AuditLogOutcome event={event} />);
    expect(screen.getByText("Succeeded · No change").className).toContain("bg-brand-surface");
  });
  it("communicates failure with text, not only color", () => {
    render(<AuditLogOutcome event={{ ...event, outcome: "failure", result_code: "forbidden" }} />);
    expect(screen.getByText("Failed · Access denied")).toBeTruthy();
  });
});
