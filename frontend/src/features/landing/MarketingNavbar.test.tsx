import { fireEvent, render, screen } from "@testing-library/react";
import MarketingNavbar from "./MarketingNavbar";
import { navLinks } from "./landing-data";

describe("MarketingNavbar", () => {
  it("renders the brand home link, navigation anchors, and auth CTAs", () => {
    render(<MarketingNavbar />);

    expect(
      screen.getByRole("link", {
        name: /the job hackers practice engine home/i,
      }),
    ).toHaveAttribute("href", "/");

    for (const item of navLinks) {
      const link = screen.getByRole("link", { name: item.label });
      expect(link).toHaveAttribute("href", item.href);
    }

    expect(screen.getByRole("link", { name: /log in/i })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      screen.getByRole("link", { name: /start practicing/i }),
    ).toHaveAttribute("href", "/register");
  });

  it("toggles the mobile navigation drawer open and closed", () => {
    render(<MarketingNavbar />);

    const toggleButton = screen.getByRole("button", { name: /open menu/i });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("navigation", { name: /mobile navigation/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(toggleButton);

    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("navigation", { name: /mobile navigation/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /close menu/i }));

    expect(
      screen.queryByRole("navigation", { name: /mobile navigation/i }),
    ).not.toBeInTheDocument();
  });
});