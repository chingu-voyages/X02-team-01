"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Captions,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";

export default function HeroSection() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(true);

  return (
    <section className="relative overflow-hidden bg-white py-14 sm:py-20 lg:py-24">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
        {/* Copy Column */}
        <div className="lg:col-span-6">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-primary">
            THE JOB HACKERS PRACTICE ENGINE
          </p>

          <h1 className="mt-3 text-4xl font-bold tracking-tight text-brand-primary-dark sm:text-5xl lg:text-[3.35rem] lg:leading-[1.1]">
            Practice with purpose. Prepare with confidence.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-7 text-brand-text/80 sm:text-lg">
            Strengthen your knowledge, learn from your answers and build the
            confidence to take your next certification exam.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <Link
              href="/register"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-accent px-6 py-3 text-sm font-semibold text-brand-text shadow-xs transition-colors hover:bg-brand-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary-dark sm:text-base"
            >
              Start Practicing
            </Link>

            <button
              type="button"
              onClick={() => setIsPlaying((prev) => !prev)}
              className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-primary-dark bg-white px-6 py-3 text-sm font-semibold text-brand-primary-dark transition-colors hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary-dark sm:text-base"
            >
              <Play className="size-4 fill-current" aria-hidden="true" />
              Watch Demo
            </button>
          </div>
        </div>

        {/* Walkthrough Media Player Column */}
        <div className="lg:col-span-6">
          <div className="relative overflow-hidden rounded-2xl border border-brand-border bg-brand-surface p-4 shadow-sm sm:p-5">
            <span className="absolute top-3.5 right-3.5 z-10 rounded-md bg-brand-primary-dark px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white">
              Poster image
            </span>

            {/* Simulated App Frame */}
            <div className="relative flex aspect-16/10 flex-col justify-between overflow-hidden rounded-xl border border-brand-border bg-white p-4 sm:p-6">
              <div className="flex h-full gap-4">
                <div className="hidden w-1/4 rounded-lg bg-brand-surface sm:block" />
                <div className="flex flex-1 flex-col justify-center gap-3">
                  <div className="h-3 w-2/5 rounded-full bg-brand-secondary/60" />
                  <div className="h-3 w-4/5 rounded-full bg-brand-secondary/60" />
                  <div className="h-3 w-3/5 rounded-full bg-brand-secondary/40" />
                  <div className="mt-2 h-8 w-full rounded-lg bg-brand-surface" />
                  <div className="h-8 w-full rounded-lg bg-brand-surface" />
                  <div className="mt-1 h-7 w-28 rounded-lg bg-brand-primary-dark/20" />
                </div>
              </div>

              {/* Center Play Button Overlay */}
              <button
                type="button"
                aria-label={
                  isPlaying
                    ? "Pause walkthrough preview"
                    : "Play walkthrough preview"
                }
                onClick={() => setIsPlaying((prev) => !prev)}
                className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-2 border-brand-primary-dark bg-white text-brand-primary-dark shadow-md transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary-dark"
              >
                {isPlaying ? (
                  <Pause className="size-6 fill-current" />
                ) : (
                  <Play className="ml-0.5 size-6 fill-current" />
                )}
              </button>

              <div className="relative z-10 rounded-lg border border-brand-border bg-brand-surface px-3 py-1.5 text-xs text-brand-text/75">
                Media: product walkthrough video, about 30–45 s
              </div>
            </div>
          </div>

          {/* Player Control Bar */}
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              aria-label={isPlaying ? "Pause" : "Play"}
              onClick={() => setIsPlaying((prev) => !prev)}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-brand-border bg-white text-brand-primary-dark hover:bg-brand-surface"
            >
              {isPlaying ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </button>

            <div className="h-1.5 min-w-28 flex-1 overflow-hidden rounded-full bg-brand-border">
              <div
                className={`h-full rounded-full bg-brand-primary-dark transition-all duration-500 ${
                  isPlaying ? "w-1/3" : "w-0"
                }`}
              />
            </div>

            <span className="font-mono text-xs text-brand-text/70">
              {isPlaying ? "0:12" : "0:00"} / 0:40
            </span>

            <button
              type="button"
              aria-label={isMuted ? "Unmute" : "Mute"}
              onClick={() => setIsMuted((prev) => !prev)}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-brand-border bg-white text-brand-primary-dark hover:bg-brand-surface"
            >
              {isMuted ? (
                <VolumeX className="size-4" />
              ) : (
                <Volume2 className="size-4" />
              )}
            </button>

            <button
              type="button"
              aria-pressed={captionsOn}
              aria-label="Toggle captions"
              onClick={() => setCaptionsOn((prev) => !prev)}
              className={`inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border px-2.5 text-xs font-semibold ${
                captionsOn
                  ? "border-brand-primary-dark bg-brand-surface text-brand-primary-dark"
                  : "border-brand-border bg-white text-brand-text/70"
              }`}
            >
              <Captions className="size-4" />
            </button>

            <button
              type="button"
              aria-label="Fullscreen preview"
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-brand-border bg-white text-brand-primary-dark hover:bg-brand-surface"
            >
              <Maximize2 className="size-4" />
            </button>
          </div>

          <p className="mt-2 text-xs text-brand-text/70">
            Simulated player · final asset: approx. 30–45 s walkthrough of the
            Practice Engine
          </p>
        </div>
      </div>
    </section>
  );
}
