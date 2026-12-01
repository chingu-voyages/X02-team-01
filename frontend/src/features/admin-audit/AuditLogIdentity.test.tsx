import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AuditLogIdentity from "./AuditLogIdentity";

const actorId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

afterEach(cleanup);

describe("AuditLogIdentity", () => {
  it("reveals and hides the complete actor reference using the keyboard", async () => {
    const user = userEvent.setup();
    render(<AuditLogIdentity id={actorId} label="Actor" />);

    const toggle = screen.getByRole("button", { name: "Show actor ID" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(actorId)).toBeNull();

    toggle.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByText(actorId)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hide actor ID" }))
      .toHaveAttribute("aria-expanded", "true");

    await user.keyboard("{Enter}");
    expect(screen.queryByText(actorId)).toBeNull();
  });

  it("offers actor filtering without exposing a target filtering action", async () => {
    const user = userEvent.setup();
    const onFilterActor = vi.fn();
    render(<AuditLogIdentity id={actorId} label="Actor" onFilterActor={onFilterActor} />);
    await user.click(screen.getByRole("button", { name: "Filter by this actor" }));
    expect(onFilterActor).toHaveBeenCalledTimes(1);
    expect(onFilterActor).toHaveBeenCalledWith(actorId);
    expect(screen.getByRole("button", { name: "Filter by this actor" }).className)
      .toContain("min-h-11");
  });

  it("shows a resolved name and preserves the stable actor filter", async () => {
    const user = userEvent.setup();
    const filter = vi.fn();
    render(<AuditLogIdentity id={actorId} label="Actor" displayName="Test Administrator" onFilterActor={filter} />);
    expect(screen.getByText("Test Administrator")).toBeTruthy();
    expect(screen.queryByText(actorId)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Filter by this actor" }));
    expect(filter).toHaveBeenCalledWith(actorId);
  });

  it("falls back to the reference if a name is unavailable", () => {
    render(<AuditLogIdentity id={actorId} label="Actor" displayName={null} />);
    expect(screen.getByText("Actor · bbbbbbbb…")).toBeTruthy();
  });

  it("does not offer actions for an unknown actor", () => {
    render(<AuditLogIdentity id={null} label="Actor" onFilterActor={vi.fn()} />);
    expect(screen.getByText("Actor · Unknown")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
