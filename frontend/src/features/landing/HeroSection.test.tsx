import { fireEvent, render, screen } from "@testing-library/react";
import HeroSection from "./HeroSection";

describe("HeroSection", () => {
  it("renders the hero headline, description, and primary registration CTA", () => {
    render(<HeroSection />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /practice with purpose\. prepare with confidence\./i,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: /start practicing/i }),
    ).toHaveAttribute("href", "/register");
  });

  it("toggles walkthrough playback, mute, and captions controls", () => {
    render(<HeroSection />);

    expect(screen.getByText("0:00 / 0:40")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /watch demo/i }));
    expect(screen.getByText("0:12 / 0:40")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /pause walkthrough preview/i }),
    );
    expect(screen.getByText("0:00 / 0:40")).toBeInTheDocument();

    const muteButton = screen.getByRole("button", { name: /^mute$/i });
    fireEvent.click(muteButton);
    expect(
      screen.getByRole("button", { name: /^unmute$/i }),
    ).toBeInTheDocument();

    const captionsButton = screen.getByRole("button", {
      name: /toggle captions/i,
    });
    expect(captionsButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(captionsButton);
    expect(captionsButton).toHaveAttribute("aria-pressed", "false");
  });
});