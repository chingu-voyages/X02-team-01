import type { ReactNode, Ref } from "react";

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  note?: ReactNode;
  status?: string;
  stepLabel?: string;
  action?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}

export default function PageHeader({
  title,
  subtitle,
  note,
  status,
  stepLabel,
  action,
  headingRef,
}: PageHeaderProps) {
  return (
    <header className="flex min-w-0 flex-col gap-5 md:flex-row md:items-start md:justify-between md:gap-8">
      <div className="min-w-0 flex-1">
        {stepLabel && (
          <p className="mb-2 text-xs font-bold uppercase tracking-widest text-brand-primary">
            {stepLabel}
          </p>
        )}

        <h1
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="flex flex-wrap items-baseline rounded text-2xl font-bold tracking-tight text-brand-text focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-primary md:text-3xl"
        >
          <span>{title}</span>
          {status && (
            <span
              aria-hidden="true"
              className="ml-2 font-normal text-brand-text/60"
            >
              · {status}
            </span>
          )}
        </h1>

        {subtitle && (
          <p className="mt-2.5 text-sm leading-relaxed text-brand-text/80 sm:text-base">
            {subtitle}
          </p>
        )}

        {note && (
          <p className="mt-2 text-xs text-brand-text/65 sm:text-sm">{note}</p>
        )}
      </div>

      {action && <div className="w-full shrink-0 md:w-auto">{action}</div>}
    </header>
  );
}