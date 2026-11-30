import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

import CatalogGuidanceBanner from "./CatalogGuidanceBanner";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

describe("CatalogGuidanceBanner", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders practice exam availability guidance and links to Manage Exams", () => {
    render(<CatalogGuidanceBanner />);

    const region = screen.getByRole("region", {
      name: "Practice exam availability",
    });
    expect(region).toBeTruthy();

    expect(
      screen.getByText(
        /Publishing certifications, categories and questions does not automatically publish a practice exam\./,
      ),
    ).toBeTruthy();

    const manageLink = screen.getByRole("link", {
      name: "Open Manage Exams",
    });
    expect(manageLink.getAttribute("href")).toBe("/admin/practice-exams");
  });
});