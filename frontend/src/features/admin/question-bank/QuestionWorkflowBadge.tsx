import { questionStatusClasses, type QuestionWorkflowStatus } from "@/lib/question-workflow";

export default function QuestionWorkflowBadge({ status }: { status: QuestionWorkflowStatus }) {
  return (
    <span className={`inline-flex max-w-full items-center justify-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-center text-xs font-bold leading-5 ${questionStatusClasses(status)}`}>
      {status}
    </span>
  );
}
