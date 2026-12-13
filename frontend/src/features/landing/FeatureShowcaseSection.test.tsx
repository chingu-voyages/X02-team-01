import {
  act,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import FeatureShowcaseSection from "./FeatureShowcaseSection";
import { featureShowCaseItems } from "./landing-data";

describe("FeatureShowcaseSection", () => {
  let callbacks: IntersectionObserverCallback[];
  let reducedMotion: boolean;

  beforeEach(() => {
    callbacks = [];
    reducedMotion = false;

    vi.spyOn(
      HTMLMediaElement.prototype,
      "play",
    ).mockResolvedValue(undefined);

    vi.spyOn(
      HTMLMediaElement.prototype,
      "pause",
    ).mockImplementation(() => {});

    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          callbacks.push(callback);
        }

        observe = vi.fn();
        disconnect = vi.fn();
      },
    );

    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: reducedMotion,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function setVisibility(visible: boolean) {
    act(() => {
      callbacks[0](
        [
          {
            isIntersecting: visible,
            intersectionRatio: visible ? 0.5 : 0,
          } as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver,
      );
    });
  }

  it("renders all five features and optimized previews", () => {
    render(<FeatureShowcaseSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /everything you need to prepare/i,
      }),
    ).toBeInTheDocument();

    expect(featureShowCaseItems).toHaveLength(5);

    for (const item of featureShowCaseItems) {
      expect(
        screen.getByRole("heading", {
          level: 3,
          name: item.title,
        }),
      ).toBeInTheDocument();

      const video = screen.getByLabelText(item.mediaCaption);

      expect(video).toHaveAttribute("preload", "none");
      expect(video).toHaveAttribute("loop");
      expect(video).not.toHaveAttribute("autoplay");

      expect(video).toHaveAttribute(
        "poster",
        expect.stringMatching(
          /^\/images\/features\/.+\.webp$/,
        ),
      );

      expect(
        video.querySelector("source"),
      ).toHaveAttribute("src", item.videoSrc);
    }
  });

  it("preserves AI guidance without internal annotations", () => {
    render(<FeatureShowcaseSection />);

    expect(
      screen.queryByText(
        /conditional · pending po validation/i,
      ),
    ).not.toBeInTheDocument();

    expect(
      screen.getByText(
        /ai-assisted feedback is supporting guidance/i,
      ),
    ).toBeInTheDocument();
  });

  it("supports manual play, pause and static preview", () => {
    render(<FeatureShowcaseSection />);

    const item = featureShowCaseItems[0];
    const video = screen.getByLabelText(item.mediaCaption);

    setVisibility(true);

    const play = vi.mocked(
      HTMLMediaElement.prototype.play,
    );

    const pause = vi.mocked(
      HTMLMediaElement.prototype.pause,
    );

    play.mockClear();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Play demo: ${item.title}`,
      }),
    );

    expect(play).toHaveBeenCalled();

    fireEvent.play(video);

    pause.mockClear();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Pause demo: ${item.title}`,
      }),
    );

    expect(pause).toHaveBeenCalled();

    fireEvent.pause(video);

    fireEvent.click(
      screen.getByRole("button", {
        name: `Show static preview: ${item.title}`,
      }),
    );

    expect(
      screen.getByText("Static preview"),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: `Play demo: ${item.title}`,
      }),
    ).toBeInTheDocument();
  });

  it("plays visible recordings and pauses off-screen recordings", () => {
    render(<FeatureShowcaseSection />);

    const play = vi.mocked(
      HTMLMediaElement.prototype.play,
    );

    const pause = vi.mocked(
      HTMLMediaElement.prototype.pause,
    );

    expect(play).not.toHaveBeenCalled();

    setVisibility(true);

    expect(play).toHaveBeenCalled();

    pause.mockClear();

    setVisibility(false);

    expect(pause).toHaveBeenCalled();
  });

  it("respects reduced-motion preferences", () => {
    reducedMotion = true;

    render(<FeatureShowcaseSection />);

    setVisibility(true);

    expect(
      HTMLMediaElement.prototype.play,
    ).not.toHaveBeenCalled();

    expect(
      screen.getAllByText("Static preview"),
    ).toHaveLength(featureShowCaseItems.length);
  });
});
