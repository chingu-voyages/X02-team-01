"use client";

import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import {
  accessActions,
  accessPrimary,
  accessSecondary,
} from "@/features/admin/user-management/utils/user-management-ui";

export { accessActions, accessPrimary, accessSecondary };

const focusable =
  "a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]), textarea:not(:disabled), select:not(:disabled), [tabindex='0']";

interface AccessDialogProps {
  title: string;
  busy: boolean;
  onCancel: () => void;
  children: ReactNode;
}

export default function AccessDialog({
  title,
  busy,
  onCancel,
  children,
}: AccessDialogProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const node = panel.current;
    (
      node?.querySelector<HTMLElement>("[data-dialog-cancel]:not(:disabled)") ??
      node
    )?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  useEffect(() => {
    if (busy) panel.current?.focus();
  }, [busy]);

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!busy) onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const elements = Array.from(
      panel.current?.querySelectorAll<HTMLElement>(focusable) ?? [],
    );
    const index = elements.findIndex(
      (element) => element === document.activeElement,
    );
    if (!elements.length) {
      event.preventDefault();
      return;
    }
    if (
      index < 0 ||
      (event.shiftKey && index === 0) ||
      (!event.shiftKey && index === elements.length - 1)
    ) {
      event.preventDefault();
      (event.shiftKey ? elements.at(-1) : elements[0])?.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-[1px] sm:p-4">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy}
        tabIndex={-1}
        onKeyDown={keyboard}
        className="max-h-[calc(100dvh-1.5rem)] w-full max-w-lg min-w-0 space-y-4 overflow-y-auto overscroll-contain rounded-2xl border border-brand-border bg-white p-5 text-brand-text shadow-xl outline-none sm:max-h-[calc(100dvh-2rem)] sm:p-6 wrap-anywhere"
      >
        <h2 id={titleId} className="text-lg font-bold text-brand-text">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}

export function AccessError({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 wrap-anywhere"
    >
      {message}
    </p>
  );
}
