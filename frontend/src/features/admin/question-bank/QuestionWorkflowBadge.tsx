import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  FileCheck,
  FilePenLine,
  MessageSquareWarning,
  Minus,
  Send,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { questionStatusClasses, type QuestionWorkflowStatus } from "@/lib/question-workflow";

const statusIcons = {
  Draft: FilePenLine,
  Submitted: Send,
  "In Review": ClipboardCheck,
  "Changes Requested": MessageSquareWarning,
  "Approved Draft": FileCheck,
  Published: CheckCircle2,
  Rejected: XCircle,
  Inactive: Minus,
  Retired: Archive,
} satisfies Record<QuestionWorkflowStatus, LucideIcon>;

export default function QuestionWorkflowBadge({ status }: { status: QuestionWorkflowStatus }) {
  const StatusIcon = statusIcons[status];

  return (
    <span className={`inline-flex max-w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-center text-xs font-bold leading-5 ${questionStatusClasses(status)}`}>
      <StatusIcon aria-hidden="true" className="size-3.5 shrink-0" />
      {status}
    </span>
  );
}
