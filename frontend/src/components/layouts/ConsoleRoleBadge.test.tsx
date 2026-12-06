import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import ConsoleRoleBadge from "./ConsoleRoleBadge";

afterEach(() => {
  cleanup();
});

describe("ConsoleRoleBadge", () => {
  it.each([
    ["administrator", "ADMIN CONSOLE"],
    ["contributor", "CONTRIBUTOR CONSOLE"],
    ["learner", "LEARNER CONSOLE"],
  ] as const)(
    "renders a brand-accent pill without icons for %s",
    (role, expectedLabel) => {
      render(<ConsoleRoleBadge role={role} />);

      const badge = screen
        .getByText(expectedLabel)
        .closest("span[data-role-badge]");

      expect(badge).toHaveAttribute("data-role-badge", role);
      expect(badge).toHaveClass(
        "rounded-full",
        "border-brand-accent",
        "bg-brand-accent",
        "text-brand-text",
        "px-3",
        "py-1",
      );
      expect(badge?.querySelector("svg")).toBeNull();
    },
  );

  it("falls back to LEARNER CONSOLE when role is null", () => {
    render(<ConsoleRoleBadge role={null} />);

    const badge = screen
      .getByText("LEARNER CONSOLE")
      .closest("span[data-role-badge]");

    expect(badge).toHaveAttribute("data-role-badge", "learner");
    expect(badge).toHaveClass(
      "rounded-full",
      "border-brand-accent",
      "bg-brand-accent",
      "text-brand-text",
    );
    expect(badge?.querySelector("svg")).toBeNull();
  });

  it("applies compact sizing when compact is true", () => {
    render(<ConsoleRoleBadge role="administrator" compact />);

    const badge = screen
      .getByText("ADMIN CONSOLE")
      .closest("span[data-role-badge]");

    expect(badge).toHaveClass("mt-1.5", "px-2.5", "py-0.5", "text-[9px]");
    expect(badge?.querySelector("svg")).toBeNull();
  });
});
