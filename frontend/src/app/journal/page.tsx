"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useDemoSession } from "@/features/auth/AuthProvider";
import AnswerJournalScreen from "@/features/answer-journal/AnswerJournalScreen";
import { parseJournalOffset } from "@/lib/journal";

function JournalPageContent() {
  const { token, ready } = useDemoSession();
  const search = useSearchParams();
  if (!ready || !token) return <p role="status">Checking session...</p>;
  return <AnswerJournalScreen accessToken={token} initialOffset={parseJournalOffset(search.get("offset"))} />;
}

export default function JournalPage() {
  // Console supplies the main landmark and mobile/desktop padding.
  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl text-brand-text">
      <Suspense fallback={<p role="status">Loading your journal...</p>}>
        <JournalPageContent />
      </Suspense>
    </div>
  );
}
