import { AlertCircle } from "lucide-react";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;

  return (
    <p
      id={id}
      className="mt-2 flex items-start gap-1.5 text-xs font-medium text-red-700 sm:text-sm"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">{message}</span>
    </p>
  );
}

export function ErrorNotice({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 p-3.5 text-sm text-red-900"
    >
      <AlertCircle
        className="mt-0.5 size-5 shrink-0 text-red-600"
        aria-hidden="true"
      />
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <p className="font-semibold">{title}</p>
        <p className="text-red-800">{message}</p>
      </div>
    </div>
  );
}
