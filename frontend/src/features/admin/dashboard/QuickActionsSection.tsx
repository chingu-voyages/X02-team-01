import Link from "next/link";
import {
  ArrowUpRight,
  BookOpenCheck,
  FilePlus2,
  Info,
  Users,
} from "lucide-react";

const quickActions = [
  {
    href: "/admin/questions/new",
    label: "Create Question",
    subtitle: "Question Bank",
    icon: FilePlus2,
  },
  {
    href: "/admin/practice-exams",
    label: "Manage Exams",
    subtitle: "Practice Exams",
    icon: BookOpenCheck,
  },
  {
    href: "/admin/users",
    label: "Manage Users",
    subtitle: "Users & Access",
    icon: Users,
  },
] as const;

export default function QuickActionsSection() {
  return (
    <section aria-labelledby="quick-actions-heading" className="space-y-3">
      <h2
        id="quick-actions-heading"
        className="text-base font-bold text-brand-text sm:text-lg"
      >
        Quick Actions
      </h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {quickActions.map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className="group flex items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs transition-colors hover:border-brand-primary/50 hover:bg-brand-surface/50 focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none sm:p-5"
          >
            <div className="flex items-center gap-3.5">
              <span
                aria-hidden="true"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-primary text-white sm:size-11"
              >
                <action.icon className="size-5" />
              </span>

              <div>
                <p className="text-sm font-bold text-brand-text">
                  {action.label}
                </p>
                <p className="mt-0.5 text-xs text-brand-text/65">
                  {action.subtitle}
                </p>
              </div>
            </div>

            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-brand-border bg-white text-brand-primary transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            >
              <ArrowUpRight className="size-4" />
            </span>
          </Link>
        ))}
      </div>

      <p className="flex items-start gap-2 pt-1 text-xs leading-5 text-brand-text/65">
        <Info
          aria-hidden="true"
          className="mt-0.5 size-3.5 shrink-0 text-brand-text/50"
        />
        <span>
          Date and exam filters apply to Completed Attempts, Participating
          Learners and the exam table. Registered Learners and Pending Question
          Reviews always show current totals.
        </span>
      </p>
    </section>
  );
}
