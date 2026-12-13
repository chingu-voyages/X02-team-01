"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight, Play } from "lucide-react";

export default function HeroSection() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);

  function playDemo() {
    const video = videoRef.current;
    if (!video) return;

    setPlaybackError(false);

    void video.play().catch(() => {
      setPlaybackError(true);
    });
  }

  return (
    <section className="relative isolate overflow-hidden bg-brand-primary-dark bg-[radial-gradient(ellipse_at_top_right,#ff99334d_0%,transparent_36%),linear-gradient(115deg,#161641_0%,#242465_55%,#333399_100%)] pt-10 pb-36 sm:pt-16 sm:pb-44 lg:pt-24 lg:pb-60 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-36 sm:after:h-44 lg:after:h-64 after:bg-[linear-gradient(to_bottom,transparent_0%,#e5e4f310_15%,#e5e4f340_35%,#e5e4f380_55%,#e5e4f3c9_77%,#e5e4f3_100%)]">
      <div className="relative z-10 mx-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-10 px-5 sm:px-8 lg:w-[80%] lg:grid-cols-12 lg:gap-12 lg:px-0">
        {/* Copy Column */}
        <div className="min-w-0 lg:col-span-5">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-accent">
            THE JOB HACKERS PRACTICE ENGINE
          </p>

          <h1 className="mt-5 max-w-xl font-[family-name:var(--font-poppins)] text-[2rem] font-semibold leading-[1.12] tracking-[-0.035em] text-white sm:text-[2.75rem] lg:max-w-[13ch] lg:text-[clamp(2.75rem,4vw,3.6rem)]">
            Practice with purpose. Prepare with confidence.
          </h1>

          <p className="mt-6 max-w-[27rem] text-base leading-[1.8] text-white/85">
            Strengthen your knowledge, learn from your answers and build the
            confidence to take your next certification exam.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/register"
              className="inline-flex min-h-12 items-center justify-center gap-3 rounded-[10px] bg-brand-accent px-6 py-3 bg-linear-to-br from-[#ffb65c] to-brand-accent text-sm font-semibold text-brand-text shadow-[0_8px_24px_#ff993340] transition-colors hover:bg-brand-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:text-base"
            >
              Start Practicing
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={playDemo}
              className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/50 bg-white/10 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:text-base"
            >
              <Play className="size-4 fill-current" aria-hidden="true" />
              Watch Demo
            </button>
          </div>
        </div>

        {/* Product walkthrough */}
        <figure className="min-w-0 lg:col-span-7">
          <div className="relative isolate overflow-hidden rounded-2xl border border-white/25 bg-brand-primary-dark shadow-xl">
            <div
              aria-hidden="true"
              className="flex h-8 items-center gap-1.5 bg-[#eeecf8] px-4"
            >
              <span className="size-2 rounded-full bg-brand-secondary" />
              <span className="size-2 rounded-full bg-brand-secondary" />
              <span className="size-2 rounded-full bg-brand-secondary" />
              <span className="ml-3 h-4 flex-1 rounded-md bg-white/90" />
            </div>

            <div className="relative">
              <video
                ref={videoRef}
                src="/videos/hero-walkthrough.mp4"
                poster="/images/hero-poster.webp"
                preload="none"
                controls
                playsInline
                aria-label="Practice Engine walkthrough"
                onPlay={() => {
                  setHasStarted(true);
                  setPlaybackError(false);
                }}
                onError={() => setPlaybackError(true)}
                className="block aspect-video w-full bg-brand-primary-dark object-contain"
              >
                Your browser does not support video playback.
              </video>

              {!hasStarted && (
                <button
                  type="button"
                  aria-label="Play walkthrough"
                  onClick={playDemo}
                  className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-linear-to-br from-[#ffb65c] to-brand-accent text-brand-primary-dark shadow-[0_8px_24px_#ff993340] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-reduce:transition-none sm:size-20"
                >
                  <Play
                    className="ml-1 size-7"
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          </div>

          <figcaption className="mt-3 text-xs leading-relaxed text-white/80">
            Take a closer look at the Practice Engine.
          </figcaption>

          {playbackError && (
            <p role="status" className="mt-2 text-sm text-white">
              Unable to start the video. Please try the player controls.
            </p>
          )}
        </figure>
      </div>
    </section>
  );
}
