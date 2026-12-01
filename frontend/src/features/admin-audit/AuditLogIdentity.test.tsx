import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import AuditLogIdentity from "./AuditLogIdentity";
import { actorInitials } from "./audit-activity-context";

afterEach(cleanup);

describe("audit actor identity", () => {
  it("derives initials from names, including whitespace and unicode", () => {
    expect(actorInitials("  Demo  Administrator ")).toBe("DA");
    expect(actorInitials("Admin")).toBe("A");
    expect(actorInitials("Éva 李")).toBe("É李");
    expect(actorInitials(" ")).toBe("?");
    expect(actorInitials(null)).toBe("?");
  });
  it("uses the shared theme and marks initials decorative", () => {
    render(<AuditLogIdentity id="actor" displayName="Demo Administrator" currentRole="administrator" />);
    expect(screen.getByText("Demo Administrator")).toBeTruthy();
    expect(screen.getByText("DA")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("DA").className).toContain("bg-brand-secondary");
    expect(screen.getByText("Current role: Administrator")).toBeTruthy();
    expect(screen.queryByText("actor", { exact: true })).toBeNull();
  });
  it("does not invent identities for missing accounts or unauthenticated attempts", () => {
    const { rerender } = render(<AuditLogIdentity id="actor" />);
    expect(screen.getByText("Account unavailable")).toBeTruthy();
    rerender(<AuditLogIdentity id={null} displayName="Wrong name" currentRole="administrator" />);
    expect(screen.getByText("Unknown actor")).toBeTruthy();
    expect(screen.queryByText("Wrong name")).toBeNull();
    expect(screen.queryByText("Current role: Administrator")).toBeNull();
  });
});
