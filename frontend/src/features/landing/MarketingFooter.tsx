import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Suspense } from "react";

import BrandLogo from "@/components/ui/BrandLogo";
import { footerColumns, teamMembers } from "./landing-data";
import CopyrightYear from "./CopyrightYear";

const footerLinkClass =
  "inline-block text-sm leading-relaxed text-white/80 " +
  "transition-colors hover:text-white hover:underline " +
  "underline-offset-4 focus-visible:outline-2 " +
  "focus-visible:outline-offset-4 focus-visible:outline-brand-accent";

export default function MarketingFooter() {
  return (
    <footer className="bg-brand-primary-dark text-white">
      <div className="mx-auto w-full max-w-[1440px] px-5 pt-14 pb-8 sm:px-8 sm:pt-20 lg:w-[80%] lg:px-0">

        {/* Primary footer */}
        <div className="grid grid-cols-1 gap-x-10 gap-y-10 sm:grid-cols-3 lg:grid-cols-[1.65fr_1fr_1fr_1fr]">

          {/* Brand */}
          <div className="min-w-0 sm:col-span-3 lg:col-span-1">
            <Link
              href="/"
              aria-label="The Job Hackers Practice Engine"
              className="inline-flex max-w-full items-center text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent"
            >
              <BrandLogo className="h-auto w-60 max-w-full" />
            </Link>

            <p className="mt-5 max-w-xs text-sm leading-[1.8] text-white/75">
              Practice with purpose. Prepare with confidence.
              Build your knowledge and take the next step
              in your learning journey.
            </p>

            <a
              href="https://www.thejobhackers.org"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand-secondary transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent"
            >
              Visit The Job Hackers

              <ArrowUpRight
                className="size-4"
                aria-hidden="true"
              />
            </a>
          </div>

          {/* Footer navigation groups */}
          {footerColumns.map((column) => (
            <div
              key={column.heading}
              className="min-w-0"
            >
              <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-brand-secondary">
                {column.heading}
              </h2>

              <ul className="mt-5 space-y-3.5">
                {column.links.map((link) => (
                  <li key={link.label}>
                    {(link.href.startsWith("#") || link.href.startsWith("mailto:")) ? (
                      <a
                        href={link.href}
                        className={footerLinkClass}
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link
                        href={link.href}
                        className={footerLinkClass}
                      >
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Project team credits */}
        <section
          aria-labelledby="footer-team-heading"
          className="mt-14 border-t border-white/15 pt-10 sm:mt-16 sm:pt-12"
        >
          <div className="text-center">
            <h2
              id="footer-team-heading"
              className="text-xs font-bold uppercase tracking-[0.18em] text-brand-accent"
            >
              Built by the team
            </h2>

            <p className="mt-3 text-sm leading-relaxed text-white/70">
              The people behind the Practice Engine.
            </p>
          </div>

          <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
            {teamMembers.map((member) => {
              const content = (
                <>
                  <span
                    aria-hidden="true"
                    className="mx-auto mb-4 block h-0.5 w-7 rounded-full bg-brand-accent transition-all duration-200 group-hover:w-10 motion-reduce:transition-none"
                  />

                  <p className="flex items-center justify-center gap-1.5 font-[family-name:var(--font-poppins)] text-sm font-semibold leading-snug text-white">
                    <span>{member.name}</span>

                    {member.linkedinUrl && (
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-brand-secondary transition-colors group-hover:text-brand-accent"
                      />
                    )}
                  </p>

                  <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.1em] text-brand-secondary">
                    {member.role}
                  </p>

                  <p className="mt-3 text-xs leading-relaxed text-white/75">
                    {member.workspaceContribution}
                  </p>
                </>
              );

              const cardClass =
                "group block h-full rounded-xl " +
                "border border-white/10 bg-white/[0.035] " +
                "px-4 py-6 text-center transition-colors " +
                "hover:border-brand-secondary/40 " +
                "hover:bg-white/[0.075] " +
                "focus-visible:outline-2 " +
                "focus-visible:outline-offset-4 " +
                "focus-visible:outline-brand-accent";

              return (
                <li
                  key={member.name}
                  className="min-w-0"
                >
                  {member.linkedinUrl ? (
                    <a
                      href={member.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${member.name} on LinkedIn (opens in a new tab)`}
                      className={cardClass}
                    >
                      {content}
                    </a>
                  ) : (
                    <div className={cardClass}>
                      {content}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Copyright */}
        <div className="mt-10 border-t border-white/15 pt-6 text-center sm:mt-12">
          <p className="text-xs leading-relaxed text-white/70">
            ©{" "}
            <Suspense fallback={null}>
              <CopyrightYear />
            </Suspense>{" "}
            The Job Hackers. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
