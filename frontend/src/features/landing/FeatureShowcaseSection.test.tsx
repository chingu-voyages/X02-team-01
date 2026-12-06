import { fireEvent, render, screen } from "@testing-library/react";
import FeatureShowcaseSection from "./FeatureShowcaseSection";
import { featureShowCaseItems } from "./landing-data";

describe("FeatureShowcaseSection", () => {
  it("renders all five feature showcase rows and conditional AI disclaimer", () => {
    render(<FeatureShowcaseSection />);

    for (const item of featureShowCaseItems) {
      expect(
        screen.getByRole("heading", { level: 3, name: item.title }),
      ).toBeInTheDocument();

      const video = screen.getByLabelText(item.mediaCaption);
      expect(video).toBeInTheDocument();
      if (item.videoSrc) {
        expect(video.querySelector("source")).toHaveAttribute(
          "src",
          item.videoSrc,
        );
      }
    }

    expect(
      screen.getByText(
        /conditional · pending po validation & release readiness/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/ai-assisted feedback is supporting guidance/i),
    ).toBeInTheDocument();
  });

  it("switches playback mode between Loop, Static, and Pause loop", () => {
    render(<FeatureShowcaseSection />);

    const loopButtons = screen.getAllByRole("button", { name: /^loop$/i });
    const staticButtons = screen.getAllByRole("button", { name: /^static$/i });
    const pauseButtons = screen.getAllByRole("button", {
      name: /^pause loop$/i,
    });

    expect(loopButtons[0]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("Looping demo · muted")).toHaveLength(
      featureShowCaseItems.length,
    );

    fireEvent.click(staticButtons[0]);
    expect(staticButtons[0]).toHaveAttribute("aria-pressed", "true");
    expect(loopButtons[0]).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Static preview")).toBeInTheDocument();

    fireEvent.click(pauseButtons[0]);
    expect(pauseButtons[0]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Loop paused")).toBeInTheDocument();
  });
});
