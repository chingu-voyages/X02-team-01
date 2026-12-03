import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { QuestionWorkflowStatus } from "@/lib/question-workflow";
import QuestionWorkflowBadge from "./QuestionWorkflowBadge";

const statuses: QuestionWorkflowStatus[] = [
  "Draft",
  "Submitted",
  "In Review",
  "Changes Requested",
  "Approved Draft",
  "Published",
  "Rejected",
  "Inactive",
  "Retired",
];

afterEach(cleanup);

describe("QuestionWorkflowBadge", () => {
  it.each(statuses)("renders %s with a decorative, consistently sized icon", (status) => {
    render(<QuestionWorkflowBadge status={status} />);
    const badge = screen.getByText(status, { exact: true });
    expect(badge).toHaveClass("whitespace-nowrap", "items-center", "gap-1.5", "leading-5");
    const icons = badge.querySelectorAll("svg");
    expect(icons).toHaveLength(1);
    expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    expect(icons[0]).toHaveClass("size-3.5", "shrink-0");
  });
});
