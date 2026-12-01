import { describe, expect, it } from "vitest";
import { actionLabels, formatAuditTime, outcomeLabel, shortAuditId, targetLabel } from "./audit-log-format";
import { auditActions, type AuditLogEvent } from "@/types/admin-audit-log.types";

const example: AuditLogEvent = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  occurred_at: "2026-11-30T21:00:00Z",
  action: "question_import.published",
  actor_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  target_type: "import_batch",
  target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  outcome: "success",
  result_code: "unchanged",
};

describe("audit log display formatting", () => {
  it("provides a readable label for every backend action", () => {
    expect(auditActions.every((action) => Boolean(actionLabels[action]))).toBe(true);
  });
  it("formats UTC dates independently of browser locale", () => {
    expect(formatAuditTime(example.occurred_at)).toContain("UTC");
    expect(formatAuditTime("invalid-date")).toBe("Unknown date");
  });
  it("labels import batches and unchanged outcomes without exposing payloads", () => {
    expect(targetLabel(example)).toBe("Import batch · cccccccc…");
    expect(outcomeLabel(example)).toBe("Succeeded · No change");
    expect(outcomeLabel({ ...example, outcome: "failure", result_code: "forbidden" }))
      .toBe("Failed · Access denied");
  });
  it("handles unknown IDs explicitly", () => {
    expect(shortAuditId(null)).toBe("Unknown");
    expect(shortAuditId(example.actor_id)).toBe("bbbbbbbb…");
  });
});
