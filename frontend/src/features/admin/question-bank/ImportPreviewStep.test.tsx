import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ImportPreviewStep from "./ImportPreviewStep";
import ImportValidationTable from "./ImportValidationTable";
import type {
  QuestionImportBatch,
  QuestionImportRow,
} from "@/types/question-import-api.types";

vi.mock("@/features/questions/ImportCatalogResolution", () => ({
  default: () => <div data-testid="catalog-resolution">Catalog Resolution</div>,
}));

const baseBatch: QuestionImportBatch = {
  id: "batch-1",
  original_filename: "sample.xlsx",
  template_version: "2.0",
  status: "ready",
  total_rows: 10,
  valid_rows: 10,
  error_rows: 0,
  warning_rows: 1,
  imported_rows: 0,
  can_import: true,
  created_at: "2026-11-20T10:00:00Z",
  validated_at: "2026-11-20T10:00:05Z",
  imported_at: null,
};

const sampleRow: QuestionImportRow = {
  id: "row-1",
  row_number: 2,
  status: "valid",
  certification_code: "CLF-C02",
  category_name: "Security",
  question_type: "multiple_choice",
  question_text: "What is IAM?",
  image_filename: null,
  issues: [],
};

describe("ImportPreviewStep", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders summary metrics, preview rows, filter pills, and import action when ready", async () => {
    const user = userEvent.setup();
    const onFilterChange = vi.fn().mockResolvedValue(undefined);
    const onImport = vi.fn().mockResolvedValue(undefined);

    render(
      <ImportPreviewStep
        batch={baseBatch}
        token="admin-token"
        role="administrator"
        rows={[sampleRow]}
        rowsTotal={10}
        rowFilter="all"
        page={1}
        pageCount={1}
        visibleErrorCount={0}
        missingImages={[]}
        issueGroups={[]}
        publishResult={null}
        busy={false}
        canRecover
        onConfirmCatalog={vi.fn()}
        onUnauthorized={vi.fn()}
        onImageDrop={vi.fn()}
        onImageInput={vi.fn()}
        onFilterChange={onFilterChange}
        onPageChange={vi.fn()}
        onImport={onImport}
        onOpenPublishConfirmation={vi.fn()}
        onRevalidate={vi.fn()}
        onOpenCancelConfirmation={vi.fn()}
        onCorrectedFile={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByText("What is IAM?")).toBeTruthy();
    expect(screen.getByText("Ready to import")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Needs Attention" }));
    expect(onFilterChange).toHaveBeenCalledWith("invalid");

    await user.click(
      screen.getByRole("button", { name: "Import 10 Questions" }),
    );
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it("renders grouped errors, missing image badges, and catalog resolution when invalid", () => {
    render(
      <ImportPreviewStep
        batch={{
          ...baseBatch,
          status: "invalid",
          valid_rows: 8,
          error_rows: 2,
          can_import: false,
        }}
        token="admin-token"
        role="administrator"
        rows={[]}
        rowsTotal={0}
        rowFilter="all"
        page={1}
        pageCount={1}
        visibleErrorCount={0}
        missingImages={["architecture.png"]}
        issueGroups={[
          {
            key: "CERTIFICATION_NOT_FOUND|Missing|UNKNOWN",
            code: "CERTIFICATION_NOT_FOUND",
            message: "Certification code does not exist.",
            valuePreview: "UNKNOWN",
            count: 2,
            rowNumbers: [2, 3],
          },
        ]}
        publishResult={null}
        busy={false}
        canRecover
        onConfirmCatalog={vi.fn()}
        onUnauthorized={vi.fn()}
        onImageDrop={vi.fn()}
        onImageInput={vi.fn()}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
        onImport={vi.fn()}
        onOpenPublishConfirmation={vi.fn()}
        onRevalidate={vi.fn()}
        onOpenCancelConfirmation={vi.fn()}
        onCorrectedFile={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByTestId("catalog-resolution")).toBeTruthy();
    expect(screen.getByText("Issues to resolve")).toBeTruthy();
    expect(screen.getByText("Affects 2 rows")).toBeTruthy();
    expect(screen.getByText("architecture.png")).toBeTruthy();
    expect(screen.getByText("Import blocked")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Import .* Questions/ }),
    ).toBeNull();
  });

  it("keeps preview pagination and filtering disabled during an operation", async () => {
    const user = userEvent.setup();
    const onFilter = vi.fn().mockResolvedValue(undefined);
    const onPage = vi.fn().mockResolvedValue(undefined);
    const props = {
      batch: baseBatch,
      rows: [sampleRow],
      rowsTotal: 10,
      rowFilter: "all" as const,
      page: 2,
      pageCount: 3,
      visibleErrorCount: 0,
      onFilter,
      onPage,
    };
    const { rerender } = render(<ImportValidationTable {...props} busy />);
    const previous = screen.getByRole("button", { name: "Previous preview page" });
    const next = screen.getByRole("button", { name: "Next preview page" });
    const filter = screen.getByRole("button", { name: "Needs Attention" });
    expect(previous).toBeDisabled();
    expect(next).toBeDisabled();
    expect(filter).toBeDisabled();
    await user.click(next);
    await user.click(filter);
    expect(onPage).not.toHaveBeenCalled();
    expect(onFilter).not.toHaveBeenCalled();

    rerender(<ImportValidationTable {...props} busy={false} />);
    await user.click(screen.getByRole("button", { name: "Previous preview page" }));
    await user.click(screen.getByRole("button", { name: "Next preview page" }));
    await user.click(screen.getByRole("button", { name: "Needs Attention" }));
    expect(onPage.mock.calls).toEqual([[1], [3]]);
    expect(onFilter).toHaveBeenCalledWith("invalid");
  });
});
