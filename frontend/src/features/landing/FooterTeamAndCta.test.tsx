import { render, screen } from "@testing-library/react";
import FinalCTASection from "./FinalCTASection";
import MarketingFooter from "./MarketingFooter";
import { footerColumns, teamMembers } from "./landing-data";

describe("FinalCTASection", () => {
  it("renders the conversion headline and registration CTA", () => {
    render(<FinalCTASection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /your next achievement starts here\./i,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: /start practicing/i }),
    ).toHaveAttribute("href", "/register");
  });
});

describe("MarketingFooter", () => {
  it("renders footer link groups, legal links, and workspace contributions", () => {
    render(<MarketingFooter />);

    for (const column of footerColumns) {
      expect(
        screen.getByRole("heading", { level: 2, name: column.heading }),
      ).toBeInTheDocument();
    }

    expect(
      screen.getAllByRole("link", { name: /privacy policy/i })[0],
    ).toHaveAttribute("href", "/privacy");
    expect(
      screen.getAllByRole("link", { name: /terms of use/i })[0],
    ).toHaveAttribute("href", "/terms");

    for (const member of teamMembers) {
      expect(
        screen.getByText(member.workspaceContribution),
      ).toBeInTheDocument();
    }
  });
});
