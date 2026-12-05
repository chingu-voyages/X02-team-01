import { fireEvent, render, screen } from "@testing-library/react";
import AboutOrganizationSection from "./AboutOrganizationSection";
import ContributorSection from "./ContributorSection";
import { contributorSteps } from "./landing-data";

describe("AboutOrganizationSection", () => {
  it("renders organization heading, placeholder blocks, and external link", () => {
    render(<AboutOrganizationSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /built to support your learning journey\./i,
      }),
    ).toBeInTheDocument();

    const externalLink = screen.getByRole("link", {
      name: /learn more about the job hackers/i,
    });
    expect(externalLink).toHaveAttribute(
      "href",
      "https://www.thejobhackers.org",
    );
    expect(externalLink).toHaveAttribute("target", "_blank");
  });
});

describe("ContributorSection", () => {
  it("renders contributor CTA, governance notice, and three workflow steps", () => {
    render(<ContributorSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /share your knowledge\. help others succeed\./i,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: /become a contributor/i }),
    ).toHaveAttribute("href", "/register?role=contributor");

    expect(
      screen.getByText(/contributors cannot publish directly/i),
    ).toBeInTheDocument();

    for (const step of contributorSteps) {
      expect(
        screen.getByRole("heading", { level: 3, name: step.title }),
      ).toBeInTheDocument();
    }
  });

  it("allows switching question types and toggling the contributor preview", () => {
    render(<ContributorSection />);

    const shortAnswerButton = screen.getByRole("button", {
      name: /short answer/i,
    });
    fireEvent.click(shortAnswerButton);
    expect(shortAnswerButton).toHaveClass("bg-brand-primary-dark");

    expect(screen.getByText("0:00 / 0:40")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /play preview/i }));
    expect(screen.getByText("0:14 / 0:40")).toBeInTheDocument();
  });
});
