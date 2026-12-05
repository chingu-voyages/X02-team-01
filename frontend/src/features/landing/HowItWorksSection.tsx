import { BookOpenCheck, Compass, TrendingUp } from "lucide-react";
import { howItWorksSteps } from "./landing-data";

const stepIcons = [Compass, BookOpenCheck, TrendingUp];

export default function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-brand-primary-dark sm:text-4xl">
            Your next exam starts here.
          </h2>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {howItWorksSteps.map((item, idx) => {
            const Icon = stepIcons[idx] ?? Compass;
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
                <p className="mt-2.5 text-sm leading-6 text-brand-text/80 sm:text-base">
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
