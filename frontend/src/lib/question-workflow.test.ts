import { describe, expect, it } from "vitest";
import { questionBankStatus, questionReviewLabel, questionStatusClasses } from "./question-workflow";

const draft = { publication_status: "draft", review_status: "pending" } as const;

describe("question workflow presentation", () => {
  it("treats list and detail representations of returned questions identically", () => {
    const list = { ...draft, changes_requested: true };
    const detail = { ...draft, review_note: "Please clarify." };
    expect(questionBankStatus(list)).toBe("Changes Requested");
    expect(questionBankStatus(detail)).toBe(questionBankStatus(list));
    expect(questionReviewLabel(detail)).toBe("Changes Requested");
    expect(questionStatusClasses(questionBankStatus(detail))).toContain("bg-brand-accent-tint");
  });

  it("keeps blank feedback from turning a new draft into a returned draft", () => {
    const question = { ...draft, review_note: "  " };
    expect(questionBankStatus(question)).toBe("Draft");
    expect(questionReviewLabel(question)).toBe("Not submitted");
  });

  it("gives terminal publication state precedence over older feedback", () => {
    expect(questionBankStatus({ ...draft, publication_status: "retired", review_note: "Old feedback" })).toBe("Retired");
    expect(questionBankStatus({ ...draft, publication_status: "inactive", review_status: "rejected", review_note: "Reason" })).toBe("Rejected");
    expect(questionBankStatus({ ...draft, review_status: "approved" })).toBe("Approved Draft");
  });
});
