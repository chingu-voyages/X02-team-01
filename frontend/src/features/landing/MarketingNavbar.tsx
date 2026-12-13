"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import BrandLogo from "@/components/ui/BrandLogo";
import { navLinks } from "./landing-data";

export default function MarketingNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-brand-border bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
        <Link
          href="/"
          aria-label="The Job Hackers Practice Engine Home"
          className="inline-flex min-w-0 flex-1 items-center text-brand-primary-dark sm:flex-none lg:shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-primary-dark"
        >
          <BrandLogo className="h-auto w-full max-w-[240px] sm:w-[240px] lg:h-9 lg:w-auto lg:max-w-none" />
        </Link>

        {/* Desktop navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-5 lg:flex"
        >
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-brand-text/80 transition-colors hover:text-brand-primary-dark focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-primary-dark"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Desktop actions */}
        <div className="ml-auto hidden shrink-0 items-center gap-2 sm:flex lg:ml-0">
          <Link
            href="/login"
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-brand-primary bg-white px-4 py-2 text-sm font-semibold text-brand-primary-dark transition-colors hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary-dark"
          >
            Log In
          </Link>
          <Link
            href="/register"
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-brand-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary-dark"
          >
            Start Practicing
          </Link>
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-controls="marketing-mobile-nav"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-brand-border text-brand-primary-dark hover:bg-brand-surface lg:hidden"
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div
          id="marketing-mobile-nav"
          className="border-t border-brand-border bg-white px-4 pt-3 pb-5 lg:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-brand-text/80 hover:bg-brand-surface hover:text-brand-primary-dark"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="mt-4 flex flex-col gap-2.5 sm:hidden">
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-brand-primary bg-white px-4 py-2.5 text-sm font-semibold text-brand-primary-dark"
            >
              Log In
            </Link>
            <Link
              href="/register"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white shadow-xs"
            >
              Start Practicing
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}