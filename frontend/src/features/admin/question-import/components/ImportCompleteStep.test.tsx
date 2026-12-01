import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ImportCompleteStep from "./ImportCompleteStep";
import type {
  QuestionImportCommitResponse,
  QuestionImportPublishResponse,
} from "@/features/admin/question-import/types/question-import-api.types";

const commitResult: QuestionImportCommitResponse = {
  batch: {
    id: "batch-1",
    original_filename: "sample.xlsx",
    template_version: "2.0",
    status: "imported",
    total_rows: 3,
    valid_rows: 3,
    error_rows: 0,
    warning_rows: 0,
    imported_rows: 3,
    can_import: false,
    created_at: "2026-11-20T10:00:00Z",
    validated_at: "2026-11-20T10:00:05Z",
    imported_at: "2026-11-20T10:01:00Z",
  },
  created_count: 3,
  created_question_ids: ["q-1", "q-2", "q-3"],
  already_imported: false,
};

describe("ImportCompleteStep", () => {
  afterEach(() => {
    cleanup();
  });

  it("allows administrators to open bulk publish confirmation or reset", async () => {
    const user = userEvent.setup();
    const onOpenPublishConfirmation = vi.fn();
    const onReset = vi.fn();

    render(
      <ImportCompleteStep
        commitResult={commitResult}
        publishResult={null}
        role="administrator"
        busy={false}
        onOpenPublishConfirmation={onOpenPublishConfirmation}
        onReset={onReset}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Import complete" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/3 questions are now visible in the Question Bank/),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Approve & Publish All 3" }),
    );
    expect(onOpenPublishConfirmation).toHaveBeenCalledTimes(1);

    await user.click(
      screen.getByRole("button", { name: "Import Another File" }),
    );
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("renders publication summary once all questions are published", () => {
    const publishResult: QuestionImportPublishResponse = {
      batch: commitResult.batch,
      requested_count: 3,
      published_count: 2,
      already_published_count: 1,
      published_question_ids: ["q-1", "q-2"],
      already_published_question_ids: ["q-3"],
      all_published: true,
    };

    render(
      <ImportCompleteStep
        commitResult={commitResult}
        publishResult={publishResult}
        role="administrator"
        busy={false}
        onOpenPublishConfirmation={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByText("Publication complete")).toBeTruthy();
    expect(
      screen.getByText("2 questions were newly approved and published."),
    ).toBeTruthy();
    expect(screen.getByText("1 question was already published.")).toBeTruthy();
  });

  it("shows contributor draft guidance without publish controls", () => {
    render(
      <ImportCompleteStep
        commitResult={commitResult}
        publishResult={null}
        role="contributor"
        busy={false}
        onOpenPublishConfirmation={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByText(/This import created drafts\./)).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Approve & Publish All/ }),
    ).toBeNull();
  });
});
