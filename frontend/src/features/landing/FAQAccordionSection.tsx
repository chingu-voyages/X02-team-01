"use client";

import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { faqItems } from "./landing-data";

export default function FAQAccordionSection() {
  const [openIndex, setOpenIndex] =
    useState<number | null>(null);

  const accordionId = useId();

  return (
    <section
      id="faq"
      aria-labelledby={`${accordionId}-heading`}
      className="scroll-mt-20 bg-brand-surface py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:w-[80%] lg:px-0">

        {/* Section heading */}
        <div className="mx-auto text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.15em] text-brand-primary">
            FAQ
          </p>

          <h2
            id={`${accordionId}-heading`}
            className="font-[family-name:var(--font-poppins)] text-2xl font-semibold tracking-tight text-brand-primary-dark sm:text-3xl lg:text-[2.5rem]"
          >
            Have questions?
          </h2>
        </div>

        {/* FAQ accordion */}
        <div className="mx-auto mt-10 w-full max-w-[50rem] space-y-3 md:w-[85%] lg:mt-12 lg:w-[72%]">
          {faqItems.map((item, index) => {
            const isOpen = openIndex === index;

            const panelId =
              `${accordionId}-panel-${index}`;

            const buttonId =
              `${accordionId}-button-${index}`;

            return (
              <div
                key={item.question}
                className="rounded-xl border border-brand-border bg-white"
              >
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() =>
                      setOpenIndex((previous) =>
                        previous === index ? null : index,
                      )
                    }
                    className="flex min-h-16 w-full cursor-pointer items-center justify-between gap-4 rounded-xl px-5 py-4 text-left font-[family-name:var(--font-poppins)] text-sm font-semibold leading-relaxed text-brand-primary-dark transition-colors hover:bg-brand-surface/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:px-6 sm:text-base lg:min-h-[68px]"
                  >
                    <span>{item.question}</span>

                    {isOpen ? (
                      <Minus
                        className="size-5 shrink-0 text-brand-primary"
                        aria-hidden="true"
                      />
                    ) : (
                      <Plus
                        className="size-5 shrink-0 text-brand-primary"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </h3>

                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  hidden={!isOpen}
                  className="px-5 pb-5 text-sm leading-[1.8] text-brand-text/80 sm:px-6 sm:text-base"
                >
                  {item.answer}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
