import Link from "next/link";

export default function FinalCTASection() {
  return (
    <section className="bg-white py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl bg-brand-primary-dark px-6 py-14 text-center text-white shadow-md sm:px-12 sm:py-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_92%_12%,color-mix(in_srgb,var(--color-brand-accent)_28%,transparent),transparent_45%),radial-gradient(circle_at_18%_88%,color-mix(in_srgb,var(--color-brand-primary)_55%,transparent),transparent_55%)]"
          />

          <div className="relative z-10 mx-auto max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Your next achievement starts here.
            </h2>

            <p className="mt-3.5 text-base text-brand-secondary sm:text-lg">
              Practice with purpose. Prepare with confidence.
            </p>

            <div className="mt-8">
              <Link
                href="/register"
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-accent px-7 py-3 text-sm font-semibold text-brand-text shadow-xs transition-colors hover:bg-brand-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:text-base"
              >
                Start Practicing
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
