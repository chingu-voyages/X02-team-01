import {
  Files,
  ListChecks,
  ChartNoAxesCombined,
} from "lucide-react";
import { howItWorksSteps } from "./landing-data";

const stepIcons = [
  Files,
  ListChecks,
  ChartNoAxesCombined,
];

export default function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:w-[80%] lg:px-0">

        {/* Section heading */}
        <div className="mx-auto max-w-3xl text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.15em] text-brand-primary">
            How It Works
          </p>

          <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-semibold tracking-tight text-brand-primary-dark sm:text-3xl lg:text-[2.5rem]">
            Your next exam starts here.
          </h2>
        </div>

        {/* Practice steps */}
        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
          {howItWorksSteps.map((item, idx) => {
            const Icon = stepIcons[idx] ?? Files;
            const stepNumber = String(idx + 1).padStart(2, "0");

            return (
              <article
                key={item.step}
                className="flex min-w-0 flex-col rounded-xl border border-brand-border bg-brand-surface p-6 lg:p-8"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-primary text-white">
                    <Icon
                      className="size-5"
                      aria-hidden="true"
                    />
                  </div>

                  <span
                    aria-hidden="true"
                    className="select-none font-[family-name:var(--font-poppins)] text-4xl font-semibold leading-none tracking-tight text-brand-secondary"
                  >
                    {stepNumber}
                  </span>
                </div>

                <span className="mt-5 text-xs font-bold uppercase tracking-[0.15em] text-brand-primary">
                  {item.step}
                </span>

                <h3 className="mt-3 font-[family-name:var(--font-poppins)] text-base font-semibold leading-snug text-brand-primary-dark lg:text-lg">
                  {item.title}
                </h3>

                <p className="mt-3 text-sm leading-6 text-brand-text/80 lg:text-base">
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
