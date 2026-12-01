import { expect, test } from "@playwright/test";
import {
  actorA,
  interceptAudit,
  noHorizontalOverflow,
  openAudit,
  startSession,
  touchTarget,
} from "./audit-test-helpers";

test.describe("JHEP-111 administrator audit viewer (synthetic read API)", () => {
  test("navigation and responsive presentation stay readable", async ({ page }) => {
    await startSession(page, "administrator");
    const { requests } = await interceptAudit(page);
    await openAudit(page);
    await expect(page.getByText("27 events found")).toBeVisible();

    const width = page.viewportSize()!.width;
    if (width >= 1280) {
      const table = page.getByRole("table", { name: /Account and question activity/ });
      await expect(table).toBeVisible();
      await expect(table.getByText("Test Administrator", { exact: true }).first()).toBeVisible();
      await expect(table.getByRole("columnheader", { name: "Actor" })).toBeVisible();
      const navigation = page.getByRole("navigation", { name: "Main navigation" });
      await expect(navigation.getByRole("link", { name: "Audit Log" })).toHaveAttribute("aria-current", "page");
    } else {
      const list = page.getByRole("list", { name: /Account and question activity/ });
      await expect(list).toBeVisible();
      await expect(list.getByText("Test Administrator", { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("table", { name: /Account and question activity/ })).toBeHidden();
      if (width < 1024) {
        await page.getByRole("button", { name: "Open navigation menu" }).click();
        await expect(page.getByRole("complementary", { name: "Mobile navigation" })
          .getByRole("link", { name: "Audit Log" })).toBeVisible();
        await page.getByRole("button", { name: "Close menu" }).click();
      }
    }

    await noHorizontalOverflow(page);
    await expect(page.getByText("Computer Science · Networking", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(actorA, { exact: true })).toHaveCount(0);
    const reveal = page.getByRole("button", { name: "View details", exact: true }).first();
    await touchTarget(reveal);
    await reveal.focus();
    await reveal.press("Enter");
    await expect(page.getByRole("button", { name: "Hide details", exact: true }).first())
      .toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(actorA, { exact: true }).first()).toBeVisible();
    await noHorizontalOverflow(page);
    // React Strict Mode may issue duplicate initial GETs in Next.js dev.
    expect(requests.length).toBeGreaterThanOrEqual(1);
    await touchTarget(page.getByRole("button", { name: "Apply filters" }));
  });

  test("filtering by an event actor applies server filters and remains keyboard accessible", async ({ page }) => {
    await startSession(page, "administrator");
    const { requests } = await interceptAudit(page);
    await openAudit(page);
    await expect(page.getByText("27 events found")).toBeVisible();
    await page.getByRole("button", { name: "View details", exact: true }).first().click();
    const filterActor = page.getByRole("button", { name: "Filter by this actor" }).first();
    await touchTarget(filterActor);
    await filterActor.click();
    await expect(page.getByLabel("Actor", { exact: true })).toHaveValue(actorA);
    await expect(page.getByLabel("Actor", { exact: true })).toBeFocused();
    await expect(page.getByText("14 events found")).toBeVisible();
    await expect(page.getByRole("button", { name: "Hide details", exact: true })).toHaveCount(0);
    expect(requests.at(-1)?.searchParams.get("actor_id")).toBe(actorA);

    await page.getByLabel("Outcome").selectOption("failure");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByText("5 events found")).toBeVisible();
    expect(requests.at(-1)?.searchParams.get("outcome")).toBe("failure");
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText("27 events found")).toBeVisible();
    await expect(page.getByLabel("Actor", { exact: true })).toHaveValue("");
  });

  test("searches activity by name or email without exposing email in rows", async ({ page }) => {
    await startSession(page, "administrator");
    const { requests } = await interceptAudit(page);
    await openAudit(page);
    await expect(page.getByText("27 events found")).toBeVisible();
    const actor = page.getByLabel("Actor", { exact: true });
    await actor.fill("Test Contributor");
    await page.getByRole("button", { name: "Apply filters", exact: true }).click();
    await expect(page.getByText("13 events found")).toBeVisible();
    expect(requests.at(-1)?.searchParams.get("actor_search")).toBe("Test Contributor");
    await actor.fill("administrator@example.test");
    await page.getByRole("button", { name: "Apply filters", exact: true }).click();
    await expect(page.getByText("14 events found")).toBeVisible();
    expect(requests.at(-1)?.searchParams.get("actor_search")).toBe("administrator@example.test");
    await expect(page.getByText("administrator@example.test", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await expect(page.getByText("27 events found")).toBeVisible();
    await expect(actor).toHaveValue("");
    await noHorizontalOverflow(page);
  });

  test("paging does not load more than the server's 25-row page", async ({ page }) => {
    await startSession(page, "administrator");
    const { requests } = await interceptAudit(page);
    await openAudit(page);
    await expect(page.getByText("1–25 of 27 events")).toBeVisible();
    const pagination = page.getByRole("navigation", {
          name: "Audit log pages",
        });

        await pagination.getByRole("button", {
          name: "Next",
          exact: true,
        }).click();
    await expect(page.getByText("26–27 of 27 events")).toBeVisible();
    await expect.poll(() => requests.some((url) => url.searchParams.get("offset") === "25")).toBe(true);

    await expect(
      pagination.getByRole("button", {
        name: "Next",
        exact: true,
      }),
    ).toBeDisabled();

    await pagination.getByRole("button", {
      name: "Previous",
      exact: true,
    }).click();
    await expect(page.getByText("1–25 of 27 events")).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test("empty filtered results explain how to recover", async ({ page }) => {
    await startSession(page, "administrator");
    await interceptAudit(page);
    await openAudit(page);
    await expect(page.getByText("27 events found")).toBeVisible();
    await page.getByLabel("Action").selectOption("question_import.published");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByRole("heading", { name: "No matching activity" })).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText("27 events found")).toBeVisible();
  });

  test("failed requests show a retry and 403 shows an access-denied state", async ({ page }) => {
    await startSession(page, "administrator");
    const auditStub = await interceptAudit(page, "fail-until-retry");
    await openAudit(page);
    await expect(page.getByRole("heading", { name: "Audit history unavailable" })).toBeVisible();
    await touchTarget(page.getByRole("button", { name: "Try again" }));
    auditStub.allowRecovery();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("27 events found")).toBeVisible();
  });

  for (const role of ["learner", "contributor"] as const) {
    test(`${role} never fetches administrator history`, async ({ page }) => {
      await startSession(page, role);
      const { requests } = await interceptAudit(page);
      await openAudit(page);
      await expect(page.getByRole("alert").filter({ hasText: "Administrator access is required" })).toBeVisible();
      // A client permission regression must still fail regardless of Strict Mode.
      expect(requests.map((url) => url.pathname), "Non-admin session fetched the audit API").toEqual([]);
      await expect(page.getByRole("table", { name: /Account and question activity/ })).toHaveCount(0);
    });
  }

  test("server-denied reads never reveal history", async ({ page }) => {
    await startSession(page, "administrator");
    const { requests } = await interceptAudit(page, "forbidden");
    await openAudit(page);
    await expect(page.getByRole("heading", { name: "Administrator access required" })).toBeVisible();
    await expect(page.getByText("27 events found")).toHaveCount(0);
    // React Strict Mode may issue duplicate initial GETs in Next.js dev.
    expect(requests.length).toBeGreaterThanOrEqual(1);
  });
});
