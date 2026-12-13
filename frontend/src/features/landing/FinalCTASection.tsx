import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function FinalCTASection() {
  return (
    <section className="bg-white py-16 sm:py-20 lg:py-28">
      <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:w-[80%] lg:px-0">
        <div className="relative isolate overflow-hidden rounded-3xl bg-brand-primary-dark bg-[radial-gradient(ellipse_at_top_right,#ff99334d,transparent_43%),radial-gradient(ellipse_at_bottom_right,#cac4ed38,transparent_48%),linear-gradient(135deg,#161641_0%,#333399_100%)] px-6 py-16 text-center sm:px-12 sm:py-20 lg:py-24">

          <div className="mx-auto max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-accent">
              Get Started
            </p>

            <h2 className="mx-auto mt-5 max-w-[43rem] font-[family-name:var(--font-poppins)] text-3xl font-semibold leading-[1.2] tracking-[-0.025em] text-white sm:text-4xl lg:text-[2.75rem]">
              Your next achievement starts here.
            </h2>

            <p className="mt-5 text-base leading-relaxed text-white/85">
              Practice with purpose. Prepare with confidence.
            </p>

            <div className="mt-8">
              <Link
                href="/register"
                className="inline-flex min-h-12 items-center justify-center gap-3 rounded-[10px] bg-brand-accent bg-linear-to-br from-[#ffb65c] to-brand-accent px-6 py-3 text-sm font-bold text-brand-primary-dark shadow-[0_8px_24px_#ff993340] transition-shadow hover:shadow-[0_10px_28px_#ff993360] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:text-base"
              >
                Start Practicing

                <ArrowRight
                  className="size-4"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
