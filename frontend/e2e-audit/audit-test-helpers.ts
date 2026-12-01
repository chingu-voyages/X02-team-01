import { expect, type Locator, type Page } from "@playwright/test";
import type { AuditLogEvent, AuditLogPage, AuditOutcome } from "../src/types/admin-audit-log.types";

const auditPath = "/api/v1/admin/audit-logs";
export const actorA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const actorB = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

// Fixed, synthetic events let this UI suite run without touching development data.
const records: AuditLogEvent[] = Array.from({ length: 27 }, (_, index) => {
  const isFailure = index % 3 === 0;
  const isImport = index % 3 === 0;
  return {
    id: `${(index + 1).toString(16).padStart(8, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
    occurred_at: new Date(Date.UTC(2026, 10, 30, 21, 0 - index)).toISOString(),
    action: isImport ? "question_import.committed" : "question.published",
    actor_id: index % 2 === 0 ? actorA : actorB,
    actor_current_role: index % 2 === 0 ? "administrator" : "contributor",
    question_certification_name: isImport ? null : "Computer Science",
    question_category_name: isImport ? null : "Networking",
    question_current_type: isImport ? null : "short_answer",
    actor_name: index % 2 === 0 ? "Test Administrator" : "Test Contributor",
    target_type: isImport ? "import_batch" : "question",
    target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    outcome: isFailure ? "failure" : "success",
    result_code: isFailure ? "conflict" : "completed",
  };
});

type ResponseMode = "normal" | "forbidden" | "fail-until-retry";

// This unsigned, fake JWT is ONLY for exercising the client-side display gate.
// Never use it to assert backend authentication or authorization.
export async function startSession(page: Page, role: "administrator" | "contributor" | "learner") {
  const payload = Buffer.from(JSON.stringify({ role })).toString("base64url");
  const token = `test.${payload}.not-a-signature`;
  await page.addInitScript((value) => {
    sessionStorage.setItem("jhep_auth_token", value);
  }, token);
}

export async function interceptAudit(page: Page, mode: ResponseMode = "normal") {
  const requests: URL[] = [];
  let unavailable = mode === "fail-until-retry";

  await page.route(/\/api\/v1\/admin\/audit-logs(?:\?|$)/, async (route) => {
    const request = route.request();
    expect(request.method()).toBe("GET");
    const url = new URL(request.url());
    requests.push(url);

    if (mode === "forbidden") {
      await route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ detail: "Forbidden" }) });
      return;
    }
    // Keep the service unavailable during Strict Mode duplicate mounts.
    // Only the test clicking Try again can restore it.
    if (unavailable) {
      await route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ detail: "Unavailable" }) });
      return;
    }

    const filters = url.searchParams;
    const filtered = records.filter((item) => {
      const search = filters.get("actor_search")?.trim().toLowerCase();
      const email = item.actor_id === actorA ? "administrator@example.test" : "contributor@example.test";
      if (search && !item.actor_name?.toLowerCase().includes(search) && !email.includes(search)) return false;
      if (filters.get("action") && item.action !== filters.get("action")) return false;
      if (filters.get("actor_id") && item.actor_id !== filters.get("actor_id")) return false;
      if (filters.get("outcome") && item.outcome !== (filters.get("outcome") as AuditOutcome)) return false;
      if (filters.get("date_from") && item.occurred_at.slice(0, 10) < filters.get("date_from")!) return false;
      if (filters.get("date_to") && item.occurred_at.slice(0, 10) > filters.get("date_to")!) return false;
      return true;
    });

    const limit = Number(filters.get("limit") ?? "25");
    const offset = Number(filters.get("offset") ?? "0");
    const body: AuditLogPage = {
      items: filtered.slice(offset, offset + limit),
      total: filtered.length,
      limit,
      offset,
      has_more: offset + limit < filtered.length,
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Cache-Control": "private, no-store" },
      body: JSON.stringify(body),
    });
  });
  return {
    requests,
    allowRecovery: () => { unavailable = false; },
  };
}

export async function openAudit(page: Page) {
  await page.goto("/admin/audit-log");
  await expect(page.getByRole("heading", { name: "Audit Log" })).toBeVisible();
}

export async function noHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )).toBeLessThanOrEqual(1);
}

export async function touchTarget(control: Locator) {
  await expect(control).toBeVisible();
  const box = await control.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
}

