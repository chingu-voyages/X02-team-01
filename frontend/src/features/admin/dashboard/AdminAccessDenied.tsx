import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";

export default function AdminAccessDenied() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center py-8">
      <section
        aria-labelledby="access-denied-heading"
        className="w-full rounded-2xl border border-brand-border bg-white p-7 shadow-sm sm:p-9"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-11 items-center justify-center rounded-full bg-brand-surface text-brand-primary"
        >
          <Lock className="size-5" />
        </span>

        <p className="mt-5 text-xs font-bold uppercase tracking-widest text-brand-primary">
          Admin Console
        </p>

        <h1
          id="access-denied-heading"
          className="mt-1.5 text-2xl font-bold tracking-tight text-brand-text"
        >
          You don&apos;t have access to this page
        </h1>

        <p className="mt-3 text-sm leading-6 text-brand-text/75">
          The Admin Console and its reports are only available to
          Administrators. No dashboard data has been loaded. If you need access,
          ask an Administrator to review your role.
        </p>

        <div className="mt-6">
          <Link
            href="/exams"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-primary-dark"
          >
            <span>Go to Practice Exams</span>
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>

        <p className="mt-4 text-xs text-brand-text/55">
          Error 403 · Administrator role required
        </p>
      </section>
    </div>
  );
}
