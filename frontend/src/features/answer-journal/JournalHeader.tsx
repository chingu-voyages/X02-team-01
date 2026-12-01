import type { RefObject } from "react";
import { RefreshCw } from "lucide-react";

import PageHeader from "@/shared/components/layouts/PageHeader";

import { secondaryControlStyle } from "@/lib/journal-ui";

interface JournalHeaderProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  refreshDisabled: boolean;
  onRefresh: () => void;
}

export default function JournalHeader({
  headingRef,
  refreshDisabled,
  onRefresh,
}: JournalHeaderProps) {
  return (
    <PageHeader
      headingRef={headingRef}
      title="My Answer Journal"
      subtitle="Questions you saved from completed exams. Revisit your original answers and feedback whenever you need them."
      note="Saved questions are separate from flags used during an exam."
      action={
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshDisabled}
          className={`${secondaryControlStyle} w-full md:w-auto`}
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Refresh journal
        </button>
      }
    />
  );
}
