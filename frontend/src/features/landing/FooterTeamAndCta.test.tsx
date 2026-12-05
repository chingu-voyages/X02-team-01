import { render, screen } from "@testing-library/react";
import FinalCTASection from "./FinalCTASection";
import MarketingFooter from "./MarketingFooter";
import TeamSection from "./TeamSection";
import { footerColumns, TeamMembers } from "./landing-data";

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

describe("TeamSection", () => {
  it("renders all five team member cards with names and roles", () => {
    render(<TeamSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /meet the people behind the practice\./i,
      }),
    ).toBeInTheDocument();

    for (const member of TeamMembers) {
      expect(
        screen.getByRole("heading", { level: 3, name: member.name }),
      ).toBeInTheDocument();
    }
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

    for (const member of TeamMembers) {
      expect(
        screen.getByText(member.workspaceContribution),
      ).toBeInTheDocument();
    }
  });
});
