import { Lightbulb, ShieldCheck, Target } from "lucide-react";
import { productPillars } from "./landing-data";

const pillarIcons = {
  target: Target,
  lightbulb: Lightbulb,
  shieldCheck: ShieldCheck,
};

export default function ProductIntroduction() {
  return (
    <section className="border-y border-brand-border bg-brand-surface py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-brand-primary-dark sm:text-4xl">
            More than a practice exam.
          </h2>
          <p className="mt-4 text-base leading-7 text-brand-text/80 sm:text-lg">
            The Job Hackers Practice Engine helps you go beyond memorizing
            answers. Practice your knowledge, understand the reasoning behind
            your responses and identify opportunities to improve as you prepare
            for your next exam.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {productPillars.map((pillar) => {
            const Icon = pillarIcons[pillar.iconName];
            return (
              <article
                key={pillar.title}
                className="flex flex-col rounded-2xl border border-brand-border bg-white p-6 shadow-2xs transition-shadow hover:shadow-sm sm:p-7"
              >
                <div className="flex size-11 items-center justify-center rounded-xl bg-brand-primary-dark text-white">
                  <Icon className="size-5" aria-hidden="true" />
                </div>
                <h3 className="mt-5 text-lg font-bold text-brand-primary-dark">
                  {pillar.title}
                </h3>
                <p className="mt-2.5 text-sm leading-6 text-brand-text/80 sm:text-base">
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
