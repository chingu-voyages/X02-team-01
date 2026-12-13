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
  it("renders footer link groups, contact information, and workspace contributions", () => {
    render(<MarketingFooter />);

    for (const column of footerColumns) {
      expect(
        screen.getByRole("heading", { level: 2, name: column.heading }),
      ).toBeInTheDocument();
    }

    expect(
      screen.getByRole("link", { name: /^contact$/i }),
    ).toHaveAttribute("href", "mailto:info@thejobhackers.org");

    expect(
      screen.queryByRole("link", { name: /privacy policy/i }),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("link", { name: /terms of use/i }),
    ).not.toBeInTheDocument();

    for (const member of teamMembers) {
      expect(
        screen.getByText(member.workspaceContribution),
      ).toBeInTheDocument();
    }
  });
});
