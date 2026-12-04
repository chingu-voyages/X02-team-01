import { describe, expect, it } from "vitest";
import { emptyAuditFilters } from "@/types/admin-audit-log.types";
import { normalizeAuditFilters, validateAuditFilters } from "./audit-log-validation";

describe("audit filters", () => {
  it("accepts an empty search and trims actor IDs", () => {
    expect(validateAuditFilters(emptyAuditFilters)).toBeNull();
    const filters = normalizeAuditFilters({ ...emptyAuditFilters, actor_id: "  abc  " });
    expect(filters.actor_id).toBe("abc");
  });
  it("normalizes names, email addresses and pasted exact UUIDs", () => {
    expect(normalizeAuditFilters({ ...emptyAuditFilters, actor_search: "  Name  " }).actor_search).toBe("Name");
    expect(validateAuditFilters({ ...emptyAuditFilters, actor_search: "person@example.test" })).toBeNull();
    expect(validateAuditFilters({ ...emptyAuditFilters, actor_search: "x".repeat(256) })).toBe("User search must be 255 characters or fewer.");
    const id = "00000000-0000-4000-8000-000000000000";
    expect(normalizeAuditFilters({ ...emptyAuditFilters, actor_search: id })).toMatchObject({ actor_id: id, actor_search: "" });
  });
  it("rejects backwards and invalid UTC date ranges", () => {
    expect(validateAuditFilters({ ...emptyAuditFilters, date_from: "2026-12-01", date_to: "2026-11-30" }))
      .toMatch(/Start date/);
    expect(validateAuditFilters({ ...emptyAuditFilters, date_from: "2026-02-30" }))
      .toMatch(/valid start date/);
  });
  it("validates full UUIDs before sending them to the API", () => {
    expect(validateAuditFilters({ ...emptyAuditFilters, actor_id: "not-an-id" })).toBe("Enter the user's full ID (UUID).");
    expect(validateAuditFilters({ ...emptyAuditFilters, actor_id: "00000000-0000-4000-8000-000000000000" })).toBeNull();
  });
});
