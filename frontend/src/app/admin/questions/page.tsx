import { Suspense } from "react";
import QuestionBankScreen from "@/features/admin/question-bank/screens/QuestionBankScreen";

export default function AdminQuestionsPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-sm text-brand-text/70">
          Loading question bank...
        </p>
      }
    >
      <QuestionBankScreen />
    </Suspense>
  );
}
