import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import ConsoleRoleBadge from "./ConsoleRoleBadge";

afterEach(() => {
  cleanup();
});

describe("ConsoleRoleBadge", () => {
  it("renders a distinct high-contrast saffron pill with shield icon for administrator", () => {
    render(<ConsoleRoleBadge role="administrator" />);

    const label = screen.getByText("ADMIN CONSOLE");
    const badge = label.closest("span[data-role-badge]");

    expect(badge).toHaveAttribute("data-role-badge", "administrator");
    expect(badge).toHaveClass(
      "rounded-full",
      "border-brand-accent",
      "bg-brand-accent",
      "text-brand-text",
      "px-3",
      "py-1",
    );
    expect(badge?.querySelector("svg.lucide-shield")).not.toBeNull();
  });

  it("renders a distinct outlined lavender pill with pen-tool icon for contributor", () => {
    render(<ConsoleRoleBadge role="contributor" />);

    const label = screen.getByText("CONTRIBUTOR CONSOLE");
    const badge = label.closest("span[data-role-badge]");

    expect(badge).toHaveAttribute("data-role-badge", "contributor");
    expect(badge).toHaveClass(
      "rounded-full",
      "border-brand-secondary/70",
      "bg-brand-secondary/15",
      "text-brand-secondary",
    );
    expect(badge?.querySelector("svg.lucide-pen-tool")).not.toBeNull();
  });

  it("renders a subtle pill with graduation-cap icon for learner and null roles", () => {
    const { rerender } = render(<ConsoleRoleBadge role="learner" />);

    const learnerBadge = screen
      .getByText("LEARNER CONSOLE")
      .closest("span[data-role-badge]");
    expect(learnerBadge).toHaveAttribute("data-role-badge", "learner");
    expect(learnerBadge).toHaveClass(
      "rounded-full",
      "border-white/20",
      "bg-white/10",
      "text-white/85",
    );
    expect(
      learnerBadge?.querySelector("svg.lucide-graduation-cap"),
    ).not.toBeNull();

    rerender(<ConsoleRoleBadge role={null} />);
    expect(
      screen.getByText("LEARNER CONSOLE").closest("span[data-role-badge]"),
    ).toHaveAttribute("data-role-badge", "learner");
  });

  it("applies compact sizing when compact is true", () => {
    render(<ConsoleRoleBadge role="administrator" compact />);

    const badge = screen
      .getByText("ADMIN CONSOLE")
      .closest("span[data-role-badge]");

    expect(badge).toHaveClass("mt-1.5", "px-2.5", "py-0.5", "text-[9px]");
    expect(badge?.querySelector("svg.lucide-shield")).toHaveClass("size-3");
  });
});
