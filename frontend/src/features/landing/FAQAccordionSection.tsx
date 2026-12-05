"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { faqItems } from "./landing-data";

export default function FAQAccordionSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-center text-3xl font-bold tracking-tight text-brand-primary-dark sm:text-4xl">
          Have questions?
        </h2>

        <div className="mt-10 divide-y divide-brand-border border-y border-brand-border">
          {faqItems.map((item, index) => {
            const isOpen = openIndex === index;
            const panelId = `faq-panel-${index}`;
            const buttonId = `faq-button-${index}`;

            return (
              <div key={item.question}>
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() =>
                      setOpenIndex((prev) => (prev === index ? null : index))
                    }
                    className="flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left text-base font-semibold text-brand-primary-dark transition-colors hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary-dark sm:text-lg"
                  >
                    <span>{item.question}</span>
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-surface text-brand-primary-dark">
                      {isOpen ? (
                        <Minus className="size-4" aria-hidden="true" />
                      ) : (
                        <Plus className="size-4" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                </h3>

                {isOpen && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className="pb-5 pr-10 text-sm leading-6 text-brand-text/80 sm:text-base"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
