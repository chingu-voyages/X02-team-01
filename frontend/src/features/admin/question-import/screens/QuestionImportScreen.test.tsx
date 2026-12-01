import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QuestionImportScreen from "./QuestionImportScreen";
import {
  commitQuestionImport,
  getQuestionImportHistory,
  getQuestionImportRows,
  uploadQuestionImport,
} from "@/features/admin/question-import/api/question-import-api";
import type { QuestionImportBatch } from "@/features/admin/question-import/types/question-import-api.types";
import { ApiError } from "@/shared/api/api-client";

const { mockHandleError } = vi.hoisted(() => ({
  mockHandleError: vi.fn(),
}));

let mockSession = {
  token: "admin-token" as string | null,
  role: "administrator" as string | null,
  ready: true,
  handleError: mockHandleError,
};

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => mockSession,
}));

vi.mock("@/features/admin/question-import/api/question-import-api", () => ({
  cancelQuestionImport: vi.fn(),
  commitQuestionImport: vi.fn(),
  getQuestionImport: vi.fn(),
  getQuestionImportHistory: vi.fn(),
  getQuestionImportRows: vi.fn(),
  publishQuestionImport: vi.fn(),
  revalidateQuestionImport: vi.fn(),
  uploadQuestionImport: vi.fn(),
  uploadQuestionImportAsset: vi.fn(),
}));

vi.mock("@/features/admin/question-import/api/question-import-catalog-api", () => ({
  confirmImportCatalog: vi.fn(),
  getImportCatalogPlan: vi.fn(),
}));

const mockedGetHistory = vi.mocked(getQuestionImportHistory);

describe("QuestionImportScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = {
      token: "admin-token",
      role: "administrator",
      ready: true,
      handleError: mockHandleError,
    };
    mockedGetHistory.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 8,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders session check status before auth is ready", () => {
    mockSession = {
      token: null,
      role: null,
      ready: false,
      handleError: mockHandleError,
    };

    render(<QuestionImportScreen />);

    expect(screen.getByRole("status").textContent).toBe("Checking session...");
    expect(mockedGetHistory).not.toHaveBeenCalled();
  });

  it("renders AdminAccessDenied immediately for learners without fetching history", () => {
    mockSession = {
      token: "learner-token",
      role: "learner",
      ready: true,
      handleError: mockHandleError,
    };

    render(<QuestionImportScreen />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "You don't have access to this page",
      }),
    ).toBeTruthy();
    expect(mockedGetHistory).not.toHaveBeenCalled();
  });

  it("clears workbook selection when the authenticated session changes", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<QuestionImportScreen />);
    await user.upload(
      screen.getByLabelText("Question bank workbook"),
      new File(["xlsx"], "old.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    expect(screen.getByRole("button", { name: "Validate File" })).toBeEnabled();
    mockSession = { ...mockSession, token: "new-admin-token" };
    rerender(<QuestionImportScreen />);
    expect(screen.getByRole("button", { name: "Validate File" })).toBeDisabled();
    await waitFor(() => expect(mockedGetHistory).toHaveBeenLastCalledWith(
      "new-admin-token", { page: 1, page_size: 8 },
    ));
  });

  it("ignores an unauthorized upload response from an abandoned session", async () => {
    const user = userEvent.setup();
    let rejectUpload!: (error: Error) => void;
    vi.mocked(uploadQuestionImport).mockImplementationOnce(() =>
      new Promise((_, reject) => { rejectUpload = reject; }),
    );
    const { rerender } = render(<QuestionImportScreen />);
    await user.upload(
      screen.getByLabelText("Question bank workbook"),
      new File(["xlsx"], "old.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Validate File" }));
    expect(uploadQuestionImport).toHaveBeenCalledTimes(1);
    mockSession = { ...mockSession, token: "new-admin-token" };
    rerender(<QuestionImportScreen />);
    await act(async () => { rejectUpload(new ApiError(401, "Expired")); });
    expect(mockHandleError).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Validate File" })).toBeDisabled();
  });

  it("blocks importing when the validation preview fails", async () => {
    const user = userEvent.setup();
    const batch: QuestionImportBatch = {
      id: "batch-1", original_filename: "questions.xlsx", template_version: "2.0",
      status: "ready", total_rows: 1, valid_rows: 1, error_rows: 0,
      warning_rows: 0, imported_rows: 0, can_import: true,
      created_at: "2026-11-30T12:00:00Z", validated_at: "2026-11-30T12:00:01Z",
      imported_at: null,
    };
    vi.mocked(uploadQuestionImport).mockResolvedValueOnce(batch);
    vi.mocked(getQuestionImportRows).mockRejectedValueOnce(new Error("Preview unavailable"));
    vi.mocked(getQuestionImportRows).mockResolvedValueOnce({
      items: [], total: 0, page: 1, page_size: 100,
    });
    render(<QuestionImportScreen />);
    await user.upload(
      screen.getByLabelText("Question bank workbook"),
      new File(["xlsx"], "questions.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Validate File" }));
    expect(await screen.findByRole("heading", { name: "Preview unavailable" })).toBeTruthy();
    expect(await screen.findByRole("alert")).toHaveTextContent("Preview unavailable");
    expect(screen.queryByRole("button", { name: "Import 1 Questions" })).toBeNull();
    expect(commitQuestionImport).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Revalidate" })).toBeEnabled();
    });
  });

  it("delegates 401 Unauthorized history errors to handleError", async () => {
    const authError = new ApiError(401, "Unauthorized");
    mockedGetHistory.mockRejectedValueOnce(authError);

    render(<QuestionImportScreen />);

    await waitFor(() => {
      expect(mockHandleError).toHaveBeenCalledWith(authError);
    });
  });
});
