import {
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

import userEvent from "@testing-library/user-event";

import FAQAccordionSection from "./FAQAccordionSection";
import { faqItems } from "./landing-data";

describe("FAQAccordionSection", () => {
  it("renders seven FAQ questions collapsed by default", () => {
    render(<FAQAccordionSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /have questions\?/i,
      }),
    ).toBeInTheDocument();

    expect(faqItems).toHaveLength(7);

    for (const item of faqItems) {
      const button = screen.getByRole("button", {
        name: item.question,
      });

      expect(button).toHaveAttribute(
        "aria-expanded",
        "false",
      );

      expect(
        screen.getByText(item.answer),
      ).not.toBeVisible();
    }
  });

  it("expands one question at a time and supports closing it", () => {
    render(<FAQAccordionSection />);

    const firstButton = screen.getByRole("button", {
      name: faqItems[0].question,
    });

    const secondButton = screen.getByRole("button", {
      name: faqItems[1].question,
    });

    fireEvent.click(firstButton);

    expect(firstButton).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    expect(
      screen.getByText(faqItems[0].answer),
    ).toBeVisible();

    fireEvent.click(secondButton);

    expect(firstButton).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    expect(
      screen.getByText(faqItems[0].answer),
    ).not.toBeVisible();

    expect(secondButton).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    expect(
      screen.getByText(faqItems[1].answer),
    ).toBeVisible();

    fireEvent.click(secondButton);

    expect(secondButton).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    expect(
      screen.getByText(faqItems[1].answer),
    ).not.toBeVisible();
  });

  it("supports keyboard navigation and activation", async () => {
    const user = userEvent.setup();

    render(<FAQAccordionSection />);

    const firstButton = screen.getByRole("button", {
      name: faqItems[0].question,
    });

    await user.tab();

    expect(firstButton).toHaveFocus();

    await user.keyboard("{Enter}");

    expect(firstButton).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    expect(
      screen.getByText(faqItems[0].answer),
    ).toBeVisible();

    await user.keyboard(" ");

    expect(firstButton).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});
