import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import BrandLogo from "@/components/ui/BrandLogo";
import { footerColumns, teamMembers } from "./landing-data";
import { Suspense } from "react";
import CopyrightYear from "./CopyrightYear";

export default function MarketingFooter() {
  return (
    <footer className="border-t border-brand-border bg-brand-surface text-brand-text">
      {/* 10A · MarketingFooter */}
      <div className="mx-auto max-w-7xl px-4 pt-14 pb-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Brand column */}
          <div className="lg:col-span-5">
            <Link
              href="/"
              aria-label="The Job Hackers Practice Engine"
              className="inline-flex items-center text-brand-primary-dark"
            >
              <BrandLogo className="h-9 w-auto" />
            </Link>

            <p className="mt-4 max-w-sm text-sm leading-6 text-brand-text/80">
              [Short brand statement, supplied by The Job Hackers]
            </p>

            <div className="mt-5 flex items-center gap-3">
              {["S1", "S2", "S3"].map((social) => (
                <a
                  key={social}
                  href="#about"
                  aria-label={`Social link ${social}`}
                  className="flex size-9 items-center justify-center rounded-full border border-brand-border bg-white text-xs font-semibold text-brand-primary-dark transition-colors hover:border-brand-primary-dark hover:bg-brand-primary-dark hover:text-white"
                >
                  {social}
                </a>
              ))}
            </div>
          </div>

          {/* Link columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            {footerColumns.map((column) => (
              <div key={column.heading}>
                <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-brand-primary-dark">
                  {column.heading}
                </h2>
                <ul className="mt-4 space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      {link.href.startsWith("#") ? (
                        <a
                          href={link.href}
                          className="text-sm text-brand-text/80 underline decoration-brand-secondary underline-offset-4 transition-colors hover:text-brand-primary-dark hover:decoration-brand-primary-dark"
                        >
                          {link.label}
                        </a>
                      ) : (
                        <Link
                          href={link.href}
                          className="text-sm text-brand-text/80 underline decoration-brand-secondary underline-offset-4 transition-colors hover:text-brand-primary-dark hover:decoration-brand-primary-dark"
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
        </div>

        {/* Bottom Copyright Row */}
        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-brand-border pt-6 text-xs text-brand-text/70 sm:flex-row">
          <p>
            ©{" "}
            <Suspense fallback={null}>
              <CopyrightYear />
            </Suspense>{" "}
            The Job Hackers. All rights reserved. [Legal wording TBC]
          </p>
          <div className="flex items-center gap-5">
            <Link
              href="/privacy"
              className="underline decoration-brand-secondary underline-offset-4 hover:text-brand-primary-dark"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              className="underline decoration-brand-secondary underline-offset-4 hover:text-brand-primary-dark"
            >
              Terms of Use
            </Link>
          </div>
        </div>
      </div>

      {/* 10B · TeamWorkspaceIllustration */}
      <div className="border-t border-dashed border-brand-border bg-brand-surface py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-dashed border-brand-border bg-white p-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                "Floating app interfaces",
                "Product wireframes",
                "Sprint board",
                "Collaborative tech elements",
              ].map((label) => (
                <div
                  key={label}
                  className="rounded-xl border border-dashed border-brand-border bg-brand-surface px-3 py-4 text-center text-[11px] font-medium text-brand-text/70"
                >
                  {label}
                </div>
              ))}
            </div>

            <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {teamMembers.map((member) => {
                const content = (
                  <>
                    <span
                      aria-hidden="true"
                      className="mx-auto block h-0.5 w-6 rounded-full bg-brand-accent transition-all duration-200 group-hover:w-10"
                    />
                    <p className="inline-flex items-center justify-center gap-1 text-sm font-bold text-brand-text transition-colors group-hover:text-brand-primary">
                      <span>{member.name}</span>
                      {member.linkedinUrl && (
                        <ArrowUpRight
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-brand-text/45 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-primary"
                        />
                      )}
                    </p>
                    <p className="text-xs leading-5 text-brand-text/70">
                      {member.workspaceContribution}
                    </p>
                  </>
                );

                return (
                  <li key={member.name} className="text-center">
                    {member.linkedinUrl ? (
                      <a
                        href={member.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${member.name} on LinkedIn (opens in a new tab)`}
                        className="group block space-y-1.5 rounded-xl p-2 transition-colors hover:bg-brand-surface/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                      >
                        {content}
                      </a>
                    ) : (
                      <div className="space-y-1.5 p-2">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
