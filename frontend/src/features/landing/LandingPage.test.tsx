import { render, screen, within } from "@testing-library/react";
import LandingPage from "./LandingPage";

describe("LandingPage", () => {
  it("renders all major landmarks, sections, and footer team credits", () => {
    render(<LandingPage />);

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();

    const footer = screen.getByRole("contentinfo");
    expect(footer).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /practice with purpose\. prepare with confidence\./i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /more than a practice exam\./i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /have questions\?/i,
      }),
    ).toBeInTheDocument();

    // Standalone TeamSection was removed in favor of footer team credits
    expect(
      screen.queryByRole("heading", {
        name: /meet the people behind the practice\./i,
      }),
    ).not.toBeInTheDocument();

    for (const memberName of [
      "Elizabeth Aferi",
      "Yangchen Dema",
      "Juan Guzman",
      "John Ezekiel",
      "Lilla Tóth",
    ]) {
      expect(within(footer).getByText(memberName)).toBeInTheDocument();
    }
  });
});

describe("Landing page contributor access", () => {
  it("preserves contributor registration without the old showcase", () => {
    render(<LandingPage />);

    const footer = screen.getByRole("contentinfo");

    expect(
      within(footer).getByRole("link", {
        name: /become a contributor/i,
      }),
    ).toHaveAttribute("href", "/register?role=contributor");

    expect(
      screen.queryByRole("heading", {
        name: /share your knowledge\. help others succeed\./i,
      }),
    ).not.toBeInTheDocument();
  });
});
