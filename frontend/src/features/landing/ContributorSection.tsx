"use client";

import Link from "next/link";
import { useState } from "react";
import { FilePlus2, Pause, Play, Send, UserPlus } from "lucide-react";
import { contributorSteps } from "./landing-data";

const questionTypes = [
  "Single select",
  "Multiple select",
  "Short answer",
] as const;

const contributorIcons = [UserPlus, FilePlus2, Send];

export default function ContributorSection() {
  const [selectedType, setSelectedType] =
    useState<(typeof questionTypes)[number]>("Single select");
  const [isPlaying, setIsPlaying] = useState(false);

  return (
    <section
      id="contribute"
      className="scroll-mt-20 border-y border-brand-border bg-brand-surface py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Top Split Row */}
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-primary">
              CONTRIBUTE TO THE COMMUNITY
            </p>

            <h2 className="mt-2.5 text-3xl font-bold tracking-tight text-brand-primary-dark sm:text-4xl">
              Share your knowledge. Help others succeed.
            </h2>

            <p className="mt-4 text-base leading-7 text-brand-text/80">
              Have expertise to share? Contribute practice exam questions and
              explanations to help other learners strengthen their understanding
              and prepare for their next certification exam.
            </p>

            <div className="mt-7">
              <Link
                href="/register?role=contributor"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-primary-dark px-6 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary-dark"
              >
                Become a Contributor
              </Link>
            </div>

            <div className="mt-5 rounded-xl border border-brand-border bg-white p-3.5 text-xs leading-5 text-brand-text/80">
              <strong className="font-semibold text-brand-primary-dark">
                Governance:
              </strong>{" "}
              contributors cannot publish directly. Every question needs
              administrator approval. Learner sign-up does not grant contributor
              access.
            </div>
          </div>

          {/* ContributorPreviewMedia */}
          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-brand-border bg-white p-4 shadow-2xs sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="rounded-md border border-brand-border bg-brand-surface px-2.5 py-1 font-mono text-[11px] text-brand-text/75">
                  ContributorPreviewMedia · 4:3
                </span>
                <span className="rounded-md bg-brand-primary-dark px-2.5 py-1 text-[11px] font-semibold text-white">
                  Poster image
                </span>
              </div>

              <div className="flex aspect-4/3 flex-col justify-between rounded-xl border border-brand-border bg-brand-surface p-4 sm:p-5">
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 font-semibold text-brand-primary-dark">
                      Question type
                    </span>
                    {questionTypes.map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setSelectedType(type)}
                        className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          selectedType === type
                            ? "border-brand-primary-dark bg-brand-primary-dark text-white"
                            : "border-brand-border bg-white text-brand-text/80 hover:bg-brand-surface"
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>

                  <div>
                    <p className="font-semibold text-brand-primary-dark">
                      Question
                    </p>
                    <div className="mt-1 h-7 rounded-md border border-brand-border bg-white" />
                  </div>

                  <div>
                    <p className="font-semibold text-brand-primary-dark">
                      Answer options · mark the correct answer
                    </p>
                    <div className="mt-1.5 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="size-3 rounded-full bg-brand-primary-dark" />
                        <div className="h-5 flex-1 rounded border border-brand-border bg-white" />
                        <span className="rounded bg-brand-accent-tint px-1.5 py-0.5 text-[11px] font-semibold text-brand-text">
                          Correct
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="size-3 rounded-full border border-brand-border bg-white" />
                        <div className="h-5 flex-1 rounded border border-brand-border bg-white" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="font-semibold text-brand-primary-dark">
                      Explanation
                    </p>
                    <div className="mt-1 h-10 rounded-md border border-brand-border bg-white" />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <span className="rounded-md border border-brand-border bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-primary-dark">
                    Save Draft
                  </span>
                  <span className="rounded-md bg-brand-primary-dark px-2.5 py-1 text-[11px] font-semibold text-white">
                    Submit for Review
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2.5">
              <button
                type="button"
                aria-label={isPlaying ? "Pause preview" : "Play preview"}
                onClick={() => setIsPlaying((prev) => !prev)}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-brand-border bg-white text-brand-primary-dark hover:bg-brand-surface"
              >
                {isPlaying ? (
                  <Pause className="size-4" />
                ) : (
                  <Play className="size-4" />
                )}
              </button>
              <span className="font-mono text-xs text-brand-text/70">
                {isPlaying ? "0:14" : "0:00"} / 0:40
              </span>
            </div>

            <p className="mt-2 text-xs leading-5 text-brand-text/70">
              Preview: a contributor chooses a question type, writes the
              question and answer options, marks the correct answer, adds an
              explanation and submits it for review.
            </p>
          </div>
        </div>

        {/* Bottom 3-Step Contributor Row */}
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {contributorSteps.map((item, idx) => {
            const Icon = contributorIcons[idx] ?? UserPlus;
            return (
              <article
                key={item.step}
                className="flex flex-col rounded-2xl border border-brand-border bg-white p-6 shadow-2xs sm:p-7"
              >
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-full bg-brand-primary-dark text-white">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-[0.14em] text-brand-primary">
                    {item.step}
                  </span>
                </div>

                <h3 className="mt-5 text-lg font-bold text-brand-primary-dark">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-brand-text/80">
                  {item.description}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
