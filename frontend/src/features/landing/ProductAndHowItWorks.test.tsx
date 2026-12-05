import { render, screen } from "@testing-library/react";
import HowItWorksSection from "./HowItWorksSection";
import ProductIntroduction from "./ProductIntroduction";
import { howItWorksSteps, productPillars } from "./landing-data";

describe("ProductIntroduction", () => {
  it("renders the section heading and all three value pillars", () => {
    render(<ProductIntroduction />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /more than a practice exam\./i,
      }),
    ).toBeInTheDocument();

    for (const pillar of productPillars) {
      expect(
        screen.getByRole("heading", { level: 3, name: pillar.title }),
      ).toBeInTheDocument();
      expect(screen.getByText(pillar.description)).toBeInTheDocument();
    }
  });
});

describe("HowItWorksSection", () => {
  it("renders the section heading and three numbered steps", () => {
    render(<HowItWorksSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /your next exam starts here\./i,
      }),
    ).toBeInTheDocument();

    for (const item of howItWorksSteps) {
      expect(screen.getByText(item.step)).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 3, name: item.title }),
      ).toBeInTheDocument();
      expect(screen.getByText(item.description)).toBeInTheDocument();
    }
  });
});