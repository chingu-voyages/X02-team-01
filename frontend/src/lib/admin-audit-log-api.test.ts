import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/lib/api-client";
import { emptyAuditFilters } from "@/types/admin-audit-log.types";
import { auditPageSize, getAdminAuditLog } from "./admin-audit-log-api";

vi.mock("@/lib/api-client", () => ({ apiRequest: vi.fn() }));
afterEach(() => vi.resetAllMocks());

describe("administrator audit API", () => {
  it("encodes actor search literally and forwards the abort signal", async () => {
    const controller = new AbortController();
    await getAdminAuditLog("admin-token", {
      ...emptyAuditFilters, actor_search: "Name + tag@example.test",
    }, 0, controller.signal);
    const [url, , init] = vi.mocked(apiRequest).mock.calls[0];
    const params = new URL(url, "http://localhost").searchParams;
    expect(params.get("actor_search")).toBe("Name + tag@example.test");
    expect(params.has("actor_id")).toBe(false);
    expect(init?.signal).toBe(controller.signal);
  });
  it("sends exact server filter names through the shared authenticated client", async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 0, limit: 25, offset: 0, has_more: false });
    await getAdminAuditLog("admin-token", {
      ...emptyAuditFilters,
      date_from: "2026-11-01", action: "question_import.published",
      actor_id: "00000000-0000-4000-8000-000000000000",
      outcome: "failure",
    }, 25);
    const [url, token, init] = vi.mocked(apiRequest).mock.calls[0];
    expect(token).toBe("admin-token");
    expect(init).toMatchObject({ method: "GET" });
    const params = new URL(url, "http://localhost").searchParams;
    expect(new URL(url, "http://localhost").pathname).toBe("/admin/audit-logs");
    expect(params.get("limit")).toBe(String(auditPageSize));
    expect(params.get("offset")).toBe("25");
    expect(params.get("date_from")).toBe("2026-11-01");
    expect(params.get("action")).toBe("question_import.published");
    expect(params.get("outcome")).toBe("failure");
    expect(params.has("date_to")).toBe(false);
  });
});
