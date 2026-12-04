"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Only mounted after a complete, authorized results snapshot is validated. */
export default function LegacyReviewRedirect({ attemptId }: { attemptId: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(`/exams/${encodeURIComponent(attemptId)}/results#question-breakdown`);
  }, [attemptId, router]);

  return <p role="status">Opening question breakdown...</p>;
}
