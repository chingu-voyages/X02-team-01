"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  Bookmark,
  CircleHelp,
  Clock,
  Image as ImageIcon,
  Lightbulb,
  Pause,
  Play,
  Sparkles,
  TrendingUp,
} from "lucide-react";

import {
  featureShowCaseItems,
  type FeatureItem,
} from "./landing-data";

type PlaybackMode = "loop" | "static" | "paused";

const featureIcons = {
  "answer-feedback": Lightbulb,
  "results-history": TrendingUp,
  "saved-journal": Bookmark,
  "resume-practice": Clock,
  "short-answer-ai": Sparkles,
};

function subscribeReducedMotion(callback: () => void) {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }

  const query = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );

  query.addEventListener("change", callback);

  return () => query.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function getReducedMotionServerSnapshot() {
  return false;
}

function getVideoMimeType(src: string) {
  return src.toLowerCase().endsWith(".mp4")
    ? "video/mp4"
    : "video/webm";
}

function getPosterSrc(src: string) {
  const filename = src.split("/").pop() ?? "";

  return `/images/features/${filename.replace(/\.[^.]+$/, ".webp")}`;
}

function FeatureMediaCard({
  item,
}: {
  item: FeatureItem;
}) {
  const { videoSrc, mediaCaption, title } = item;

  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [userMode, setUserMode] =
    useState<PlaybackMode | null>(null);

  const mode =
    userMode ?? (prefersReducedMotion ? "static" : "loop");

  const [isInView, setIsInView] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasError, setHasError] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Only play recordings when sufficiently visible.
  useEffect(() => {
    const node = containerRef.current;

    if (
      !node ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsInView(
          entry.isIntersecting &&
          entry.intersectionRatio >= 0.3,
        );
      },
      { threshold: 0.3 },
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  // Synchronize playback only when relevant values change.
  useEffect(() => {
    const video = videoRef.current;

    if (!video || !videoSrc) return;

    if (mode === "static") {
      video.pause();

      if (video.readyState >= 1) {
        video.currentTime = 0;
      }

      return;
    }

    if (mode === "paused" || !isInView || hasError) {
      video.pause();
      return;
    }

    if (video.paused) {
      void video.play()?.catch(() => {
        // Manual playback remains available.
      });
    }
  }, [mode, isInView, videoSrc, hasError]);

  function togglePlayback() {
    const video = videoRef.current;

    if (!video) return;

    if (isPlaying) {
      setUserMode("paused");
      video.pause();
      return;
    }

    setUserMode("loop");
    setHasError(false);

    // Permit explicit playback without observer support.
    if (typeof IntersectionObserver === "undefined") {
      setIsInView(true);
    }

    void video.play()?.catch(() => {
      setHasError(true);
    });
  }

  return (
    <figure className="min-w-0">
      <div
        ref={containerRef}
        className="relative isolate overflow-hidden rounded-2xl border border-brand-border bg-brand-surface shadow-[0_12px_36px_#16164112]"
      >
        {videoSrc ? (
          <>
            <video
              key={videoSrc}
              ref={videoRef}
              poster={getPosterSrc(videoSrc)}
              muted
              loop
              playsInline
              preload="none"
              aria-label={mediaCaption}
              onPlay={() => {
                setIsPlaying(true);
                setHasError(false);
              }}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onError={() => {
                setHasError(true);
                setIsPlaying(false);
              }}
              className="block aspect-[16/10] w-full bg-brand-primary-dark object-contain"
            >
              <source
                src={videoSrc}
                type={getVideoMimeType(videoSrc)}
              />
            </video>

            {/* Playback status */}
            <span className="absolute bottom-3 left-3 max-w-[65%] rounded-md bg-brand-primary-dark/95 px-3 py-1.5 text-xs font-bold text-white">
              {isPlaying
                ? "Looping demo · muted"
                : mode === "static"
                  ? "Static preview"
                  : "Demo paused"}
            </span>

            {/* Compact media controls */}
            <div className="absolute right-3 bottom-3 flex items-center gap-2">
              {!isPlaying && mode !== "static" && (
                <button
                  type="button"
                  aria-label={`Show static preview: ${title}`}
                  onClick={() => setUserMode("static")}
                  className="flex size-11 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white text-brand-primary shadow-xs hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-brand-accent"
                >
                  <ImageIcon
                    className="size-4"
                    aria-hidden="true"
                  />
                </button>
              )}

              <button
                type="button"
                aria-label={
                  isPlaying
                    ? `Pause demo: ${title}`
                    : `Play demo: ${title}`
                }
                onClick={togglePlayback}
                className="flex size-11 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white text-brand-primary shadow-xs transition-colors hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-brand-accent"
              >
                {isPlaying ? (
                  <Pause
                    className="size-5"
                    aria-hidden="true"
                  />
                ) : (
                  <Play
                    className="ml-0.5 size-5"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </>
        ) : (
          <div className="flex aspect-[16/10] items-center justify-center p-6 text-center text-sm text-brand-text/70">
            Product preview unavailable.
          </div>
        )}
      </div>

      {videoSrc && (
        <figcaption className="mt-3 text-xs leading-relaxed text-brand-text/70">
          Product demonstration.
        </figcaption>
      )}

      {hasError && (
        <p role="status" className="mt-2 text-xs text-brand-text">
          Unable to play the preview. Please try again.
        </p>
      )}
    </figure>
  );
}

function FeatureRow({
  item,
  mediaFirst,
}: {
  item: FeatureItem;
  mediaFirst: boolean;
}) {
  const Icon =
    featureIcons[item.id as keyof typeof featureIcons] ??
    CircleHelp;

  return (
    <article className="grid min-w-0 grid-cols-1 items-center gap-7 md:grid-cols-2 md:gap-8 lg:gap-16">
      <div
        className={`min-w-0 ${
          mediaFirst ? "md:order-2" : "md:order-1"
        }`}
      >
        <div className="inline-flex items-center gap-2 rounded-full bg-[#eeecfa] px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-brand-primary">
          <Icon
            className="size-3.5 shrink-0"
            aria-hidden="true"
          />
          {item.eyebrow}
        </div>

        <h3 className="mt-5 font-[family-name:var(--font-poppins)] text-2xl font-semibold leading-tight tracking-[-0.025em] text-brand-primary-dark sm:text-3xl lg:text-[2.5rem]">
          {item.title}
        </h3>

        <p className="mt-4 max-w-xl text-base leading-[1.8] text-brand-text/80">
          {item.description}
        </p>

        {item.disclaimer && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-brand-accent/30 bg-brand-accent-tint p-3">
            <CircleHelp
              className="mt-0.5 size-4 shrink-0 text-brand-primary-dark"
              aria-hidden="true"
            />

            <p className="text-xs leading-relaxed text-brand-primary-dark">
              {item.disclaimer}
            </p>
          </div>
        )}
      </div>

      <div
        className={`min-w-0 ${
          mediaFirst ? "md:order-1" : "md:order-2"
        }`}
      >
        <FeatureMediaCard item={item} />
      </div>
    </article>
  );
}

export default function FeatureShowcaseSection() {
  return (
    <section
      id="features"
      className="scroll-mt-20 bg-brand-surface py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:w-[80%] lg:px-0">

        {/* Section heading */}
        <div className="mx-auto mb-14 max-w-3xl text-center lg:mb-20">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.15em] text-brand-primary">
            Features
          </p>

          <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-semibold tracking-tight text-brand-primary-dark sm:text-3xl lg:text-[2.5rem]">
            Everything you need to prepare.
          </h2>
        </div>

        {/* Alternating feature rows */}
        <div className="space-y-16 md:space-y-20 lg:space-y-28">
          {featureShowCaseItems.map((item, index) => (
            <FeatureRow
              key={item.id}
              item={item}
              mediaFirst={index % 2 === 1}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
