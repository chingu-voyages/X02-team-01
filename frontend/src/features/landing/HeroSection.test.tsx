import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HeroSection from "./HeroSection";

describe("HeroSection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the headline and registration CTA", () => {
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

  it("renders an optimized video without autoplay", () => {
    render(<HeroSection />);

    const video = screen.getByLabelText(
      "Practice Engine walkthrough",
    );

    expect(video).toHaveAttribute(
      "src",
      "/videos/hero-walkthrough.mp4",
    );

    expect(video).toHaveAttribute(
      "poster",
      "/images/hero-poster.webp",
    );

    expect(video).toHaveAttribute("preload", "none");
    expect(video).toHaveAttribute("controls");
    expect(video).not.toHaveAttribute("autoplay");
  });

  it("starts playback from both demo buttons", () => {
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);

    render(<HeroSection />);

    fireEvent.click(
      screen.getByRole("button", { name: /watch demo/i }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: /play walkthrough/i }),
    );

    expect(play).toHaveBeenCalledTimes(2);

    fireEvent.play(
      screen.getByLabelText("Practice Engine walkthrough"),
    );

    expect(
      screen.queryByRole("button", {
        name: /play walkthrough/i,
      }),
    ).not.toBeInTheDocument();
  });
});
