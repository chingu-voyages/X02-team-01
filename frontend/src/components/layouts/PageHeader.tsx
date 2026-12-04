import Link from "next/link";
import type { MouseEvent, ReactNode, Ref } from "react";

export type PageHeaderAction =
  | {
      label: string;
      href: string;
      icon?: ReactNode;
    }
  | {
      label: string;
      onClick: (event: MouseEvent<HTMLButtonElement>) => void;
      disabled?: boolean;
      icon?: ReactNode;
      ariaExpanded?: boolean;
      ariaControls?: string;
    };

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  note?: ReactNode;
  status?: string;
  stepLabel?: string;
  primaryAction?: PageHeaderAction;
  secondaryAction?: PageHeaderAction;
  action?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}

const primaryActionStyle =
  "inline-flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 py-2.5 text-center text-xs font-semibold text-brand-text shadow-xs transition-colors hover:bg-[#f98b24]/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:text-sm";

const secondaryActionStyle =
  "inline-flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-center text-xs font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:text-sm";

function renderAction(item: PageHeaderAction, className: string) {
  if ("href" in item) {
    return (
      <Link href={item.href} className={className}>
        {item.icon}
        <span>{item.label}</span>
      </Link>
    );
  }
  return (
    <button
      type="button"
      disabled={item.disabled}
      aria-expanded={item.ariaExpanded}
      aria-controls={item.ariaControls}
      onClick={item.onClick}
      className={className}
    >
      {item.icon}
      <span>{item.label}</span>
    </button>
  );
}

export default function PageHeader({
  title,
  subtitle,
  note,
  status,
  stepLabel,
  primaryAction,
  secondaryAction,
  action,
  headingRef,
}: PageHeaderProps) {
  const hasStructuredActions = Boolean(primaryAction || secondaryAction);

  return (
    <header className="relative flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-2xl bg-[#171645] p-5 text-white shadow-sm sm:px-9 sm:py-7 md:flex-row md:items-center md:gap-8">
      {/* Ambient lavender and saffron glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_96%_8%,rgba(249,139,36,0.28),transparent_42%),radial-gradient(circle_at_78%_88%,rgba(108,102,226,0.48),transparent_55%),linear-gradient(115deg,#14133d_0%,#21206b_58%,#2b2980_100%)]"
      />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col gap-2 sm:gap-2.5">
        {stepLabel && (
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/70">
            {stepLabel}
          </p>
        )}

        <h1
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="flex flex-wrap items-baseline rounded text-2xl font-bold tracking-tight text-white wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white md:text-3xl"
        >
          <span>{title}</span>
          {status && (
            <span
              aria-hidden="true"
              className="ml-2 font-normal text-brand-text"
            >
              · {status}
            </span>
          )}
        </h1>

        {subtitle && (
          <p className="max-w-2xl text-sm leading-6 text-white wrap-anywhere sm:text-base">
            {subtitle}
          </p>
        )}

        {note && <p className="text-xs text-white sm:text-sm">{note}</p>}
      </div>

      {(hasStructuredActions || action) && (
        <div className="relative z-10 w-full shrink-0 md:w-auto">
          {hasStructuredActions ? (
            <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
              {secondaryAction &&
                renderAction(secondaryAction, secondaryActionStyle)}
              {primaryAction && renderAction(primaryAction, primaryActionStyle)}
            </div>
          ) : (
            action
          )}
        </div>
      )}
    </header>
  );
}
