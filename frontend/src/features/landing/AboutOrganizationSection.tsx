import { ArrowRight } from "lucide-react";

export default function AboutOrganizationSection() {
  return (
    <section
      id="about"
      className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
        <div className="lg:col-span-6">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-primary">
            ABOUT THE JOB HACKERS
          </p>

          <h2 className="mt-2.5 text-3xl font-bold tracking-tight text-brand-primary-dark sm:text-4xl">
            Built to support your learning journey.
          </h2>

          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-dashed border-brand-border bg-brand-surface p-4 text-sm leading-6 text-brand-text/80">
              [Organization introduction: 2–3 sentences supplied or approved by
              The Job Hackers]
            </div>

            <div className="rounded-xl border border-dashed border-brand-border bg-brand-surface p-4 text-sm leading-6 text-brand-text/80">
              [Mission statement: supplied or approved by The Job Hackers]
            </div>
          </div>

          <div className="mt-6">
            <a
              href="https://www.thejobhackers.org"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 text-sm font-semibold text-brand-primary-dark underline decoration-brand-secondary underline-offset-4 transition-colors hover:text-brand-primary hover:decoration-brand-primary"
            >
              <span>Learn More About The Job Hackers</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="relative flex aspect-4/3 flex-col justify-between rounded-2xl border border-dashed border-brand-border bg-brand-surface p-5">
            <span className="self-end rounded-md bg-brand-primary-dark px-2.5 py-1 text-[11px] font-semibold text-white">
              Image placeholder
            </span>

            <p className="text-center text-sm font-medium text-brand-text/70">
              Supporting image or illustration placeholder
            </p>

            <div className="rounded-lg border border-brand-border bg-white px-3 py-2 text-xs text-brand-text/70">
              Supporting image or illustration, 4:3
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
