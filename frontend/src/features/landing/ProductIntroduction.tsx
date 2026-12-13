import { Files, Lightbulb, TrendingUp } from "lucide-react";
import { productPillars } from "./landing-data";

const pillarIcons = {
  target: Files,
  lightbulb: Lightbulb,
  shieldCheck: TrendingUp,
};

export default function ProductIntroduction() {
  return (
    <section className="bg-brand-surface bg-[linear-gradient(to_bottom,#e5e4f3_0%,#f6f6fc_70%)] pt-8 pb-16 sm:pt-10 sm:pb-20 lg:pb-24">
      <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:w-[80%] lg:px-0">
        <div className="mx-auto max-w-3xl text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.15em] text-brand-primary">
            Why the Practice Engine
          </p>
          <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-semibold tracking-tight text-brand-primary-dark sm:text-3xl lg:text-[2.5rem]">
            More than a practice exam.
          </h2>
          <p className="mx-auto mt-5 max-w-[42rem] text-base leading-7 text-brand-text/80">
            The Job Hackers Practice Engine helps you go beyond memorizing
            answers. Practice your knowledge, understand the reasoning behind
            your responses and identify opportunities to improve as you prepare
            for your next exam.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
          {productPillars.map((pillar) => {
            const Icon = pillarIcons[pillar.iconName];
            return (
              <article
                key={pillar.title}
                className="flex flex-col rounded-xl border border-brand-border bg-white p-6 shadow-2xs lg:p-8"
              >
                <div className="flex size-12 items-center justify-center rounded-xl bg-[#eeecfa] text-brand-primary">
                  <Icon className="size-5" aria-hidden="true" />
                </div>
                <h3 className="mt-5 font-[family-name:var(--font-poppins)] text-base font-semibold leading-snug text-brand-primary-dark lg:text-lg">
                  {pillar.title}
                </h3>
                <p className="mt-3 text-sm leading-6 text-brand-text/80 lg:text-base">
                  {pillar.description}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
