import { render, screen } from "@testing-library/react";
import AboutOrganizationSection from "./AboutOrganizationSection";

describe("AboutOrganizationSection", () => {
  it("renders organization heading, impact statistics, and external link", () => {
    render(<AboutOrganizationSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /empowering people\.\s*transforming careers\./i,
      }),
    ).toBeInTheDocument();

    expect(screen.getByText("2017")).toBeInTheDocument();
    expect(screen.getByText("100+")).toBeInTheDocument();
    expect(screen.getByText("5,500+")).toBeInTheDocument();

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
