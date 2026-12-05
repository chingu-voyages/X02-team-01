"use client";

import { useState } from "react";
import { featureShowCaseItems, type FeatureItem } from "./landing-data";

type PlaybackMode = "loop" | "static" | "paused";

function FeatureMediaCard({ caption }: { caption: string }) {
  const [mode, setMode] = useState<PlaybackMode>("loop");

  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-5">
        {/* Top loop progress indicator */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1 bg-brand-surface"
        >
          <div
            className={`h-full bg-brand-primary-dark transition-all ${
              mode === "loop"
                ? "w-2/3 animate-pulse"
                : mode === "paused"
                  ? "w-1/2"
                  : "w-0"
            }`}
          />
        </div>

        <span className="absolute top-3.5 right-3.5 rounded-md bg-brand-primary-dark px-2.5 py-1 text-[11px] font-semibold text-white">
          {mode === "loop"
            ? "Looping demo · muted"
            : mode === "paused"
              ? "Loop paused"
              : "Static preview"}
        </span>

        {/* Simulated Feature UI */}
        <div className="mt-4 flex aspect-16/10 flex-col justify-between rounded-xl border border-brand-border bg-brand-surface p-4 sm:p-5">
          <div className="space-y-2.5 pt-2">
            <div className="h-3 w-1/3 rounded-full bg-brand-secondary/70" />
            <div className="h-3 w-4/5 rounded-full bg-brand-secondary/70" />
            <div className="h-3 w-3/5 rounded-full bg-brand-secondary/50" />
            <div className="pt-1">
              <div className="h-8 w-full rounded-lg border border-brand-border bg-white" />
            </div>
            <div className="h-8 w-full rounded-lg border border-brand-border bg-white" />
            <div className="h-6 w-24 rounded-md bg-brand-primary-dark/25" />
          </div>

          <div className="rounded-lg border border-brand-border bg-white px-3 py-2 text-xs text-brand-text/75">
            {caption}
          </div>
        </div>
      </div>

      {/* Mode Controls */}
      <div
        role="group"
        aria-label="Preview playback mode"
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        {(
          [
            { id: "loop", label: "Loop" },
            { id: "static", label: "Static" },
            { id: "paused", label: "Pause loop" },
          ] as const
        ).map((control) => {
          const active = mode === control.id;
          return (
            <button
              key={control.id}
              type="button"
              aria-pressed={active}
              onClick={() => setMode(control.id)}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "border-brand-primary-dark bg-brand-primary-dark text-white"
                  : "border-brand-border bg-white text-brand-primary-dark hover:bg-brand-surface"
              }`}
            >
              {control.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FeatureRow({
  item,
  mediaFirst,
}: {
  item: FeatureItem;
  mediaFirst: boolean;
}) {
  return (
    <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
      <div
        className={`lg:col-span-5 ${mediaFirst ? "lg:order-2" : "lg:order-1"}`}
      >
        {item.conditionalBadge && (
          <span className="mb-3 inline-block rounded-md border border-dashed border-brand-accent bg-brand-accent-tint px-2.5 py-1 text-[11px] font-semibold text-brand-text">
            {item.conditionalBadge}
          </span>
        )}

        <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-primary">
          {item.eyebrow}
        </p>

        <h3 className="mt-2.5 text-2xl font-bold tracking-tight text-brand-primary-dark sm:text-3xl">
          {item.title}
        </h3>

        <p className="mt-3.5 text-base leading-7 text-brand-text/80">
          {item.description}
        </p>

        {item.disclaimer && (
          <p className="mt-4 rounded-xl border border-brand-border bg-white p-3 text-xs leading-5 text-brand-text/70">
            {item.disclaimer}
          </p>
        )}
      </div>

      <div
        className={`lg:col-span-7 ${mediaFirst ? "lg:order-1" : "lg:order-2"}`}
      >
        <FeatureMediaCard caption={item.mediaCaption} />
      </div>
    </div>
  );
}

export default function FeatureShowcaseSection() {
  return (
    <section
      id="features"
      className="scroll-mt-20 border-y border-brand-border bg-brand-surface py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl space-y-16 px-4 sm:px-6 lg:space-y-24 lg:px-8">
        {featureShowCaseItems.map((item, index) => (
          <FeatureRow key={item.id} item={item} mediaFirst={index % 2 === 1} />
        ))}
      </div>
    </section>
  );
}
