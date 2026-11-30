"use client";

import { Suspense } from "react";
import { useDemoSession } from "@/features/auth/AuthProvider";
import ExamHistoryScreen from "@/features/exam-history/ExamHistoryScreen";

function HistoryPageContent() {
  const { token, ready } = useDemoSession();
  if (!ready || !token) return <p role="status">Checking session...</p>;
  return <ExamHistoryScreen accessToken={token} />;
}

export default function HistoryPage() {
  // The shared Console supplies the main landmark and responsive page padding.
  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl text-brand-text">
      <Suspense fallback={<p role="status">Loading exam history...</p>}>
        <HistoryPageContent />
      </Suspense>
    </div>
  );
}
