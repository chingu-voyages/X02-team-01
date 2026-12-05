import { fireEvent, render, screen } from "@testing-library/react";
import FAQAccordionSection from "./FAQAccordionSection";
import { faqItems } from "./landing-data";

describe("FAQAccordionSection", () => {
  it("renders all FAQ questions with the first item expanded by default", () => {
    render(<FAQAccordionSection />);

    expect(
      screen.getByRole("heading", { level: 2, name: /have questions\?/i }),
    ).toBeInTheDocument();

    const firstButton = screen.getByRole("button", {
      name: faqItems[0].question,
    });
    expect(firstButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(faqItems[0].answer)).toBeInTheDocument();

    const secondButton = screen.getByRole("button", {
      name: faqItems[1].question,
    });
    expect(secondButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(faqItems[1].answer)).not.toBeInTheDocument();
  });

  it("expands a clicked question and collapses the previously open item", () => {
    render(<FAQAccordionSection />);

    const firstButton = screen.getByRole("button", {
      name: faqItems[0].question,
    });
    const secondButton = screen.getByRole("button", {
      name: faqItems[1].question,
    });

    fireEvent.click(secondButton);

    expect(firstButton).toHaveAttribute("aria-expanded", "false");
    expect(secondButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(faqItems[1].answer)).toBeInTheDocument();

    fireEvent.click(secondButton);
    expect(secondButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(faqItems[1].answer)).not.toBeInTheDocument();
  });
});