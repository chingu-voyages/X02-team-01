import type { RefObject } from "react";
import { RefreshCw } from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";

interface JournalHeaderProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  refreshDisabled: boolean;
  onRefresh: () => void;
  busy?: boolean;
}

export default function JournalHeader({
  headingRef,
  refreshDisabled,
  onRefresh,
  busy = false,
}: JournalHeaderProps) {
  return (
    <PageHeader
      headingRef={headingRef}
      title="My Answer Journal"
      subtitle="Questions you saved from completed exams. Revisit your original answers and feedback whenever you need them."
      note="Saved questions are separate from flags used during an exam."
      primaryAction={{
        label: "Refresh journal",
        onClick: onRefresh,
        disabled: refreshDisabled,
        icon: (
          <RefreshCw
            aria-hidden="true"
            className={`size-4 ${busy ? "animate-spin" : ""}`}
          />
        ),
      }}
    />
  );
}
