import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ImportSelectStep from "./ImportSelectStep";
import type { QuestionImportHistoryItem } from "@/features/admin/question-import/types/question-import-api.types";

const sampleHistoryItem: QuestionImportHistoryItem = {
  id: "batch-1",
  original_filename: "aws-security.xlsx",
  template_version: "2.0",
  status: "ready",
  total_rows: 12,
  valid_rows: 12,
  error_rows: 0,
  warning_rows: 1,
  imported_rows: 0,
  can_import: true,
  created_at: "2026-11-20T10:00:00Z",
  validated_at: "2026-11-20T10:00:05Z",
  imported_at: null,
  uploaded_by_id: "user-1",
  uploaded_by_email: "admin@example.test",
  uploaded_by_name: "Admin User",
};

describe("ImportSelectStep", () => {
  afterEach(() => {
    cleanup();
  });

  it("disables Validate File until a workbook is selected and triggers validation on click", async () => {
    const user = userEvent.setup();
    const onValidateWorkbook = vi.fn().mockResolvedValue(undefined);
    const file = new File(["xlsx"], "questions.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const { rerender } = render(
      <ImportSelectStep
        workbookFile={null}
        history={[]}
        historyLoading={false}
        historyError=""
        role="administrator"
        busy={false}
        onWorkbookInput={vi.fn()}
        onValidateWorkbook={onValidateWorkbook}
        onRetryHistory={vi.fn()}
        onOpenHistory={vi.fn()}
      />,
    );

    const validateButton = screen.getByRole("button", {
      name: "Validate File",
    }) as HTMLButtonElement;
    expect(validateButton.disabled).toBe(true);
    expect(screen.getByText("No imports yet")).toBeTruthy();

    rerender(
      <ImportSelectStep
        workbookFile={file}
        history={[]}
        historyLoading={false}
        historyError=""
        role="administrator"
        busy={false}
        onWorkbookInput={vi.fn()}
        onValidateWorkbook={onValidateWorkbook}
        onRetryHistory={vi.fn()}
        onOpenHistory={vi.fn()}
      />,
    );

    expect(screen.getByText("questions.xlsx")).toBeTruthy();
    expect(validateButton.disabled).toBe(false);

    await user.click(validateButton);
    expect(onValidateWorkbook).toHaveBeenCalledTimes(1);
  });

  it("renders recent imports with uploader info for administrators and opens selected batch", async () => {
    const user = userEvent.setup();
    const onOpenHistory = vi.fn().mockResolvedValue(undefined);

    render(
      <ImportSelectStep
        workbookFile={null}
        history={[sampleHistoryItem]}
        historyLoading={false}
        historyError=""
        role="administrator"
        busy={false}
        onWorkbookInput={vi.fn()}
        onValidateWorkbook={vi.fn()}
        onRetryHistory={vi.fn()}
        onOpenHistory={onOpenHistory}
      />,
    );

    expect(screen.getByText("aws-security.xlsx")).toBeTruthy();
    expect(screen.getByText("Ready to Import")).toBeTruthy();
    expect(screen.getByText(/Admin User/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(onOpenHistory).toHaveBeenCalledWith(sampleHistoryItem);
  });

  it("displays history error state and triggers retry", async () => {
    const user = userEvent.setup();
    const onRetryHistory = vi.fn();

    render(
      <ImportSelectStep
        workbookFile={null}
        history={[]}
        historyLoading={false}
        historyError="Unable to load import history."
        role="contributor"
        busy={false}
        onWorkbookInput={vi.fn()}
        onValidateWorkbook={vi.fn()}
        onRetryHistory={onRetryHistory}
        onOpenHistory={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "Unable to load import history.",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetryHistory).toHaveBeenCalledTimes(1);
  });
});
