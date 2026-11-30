import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QuestionImportScreen from "./QuestionImportScreen";
import { getQuestionImportHistory } from "@/lib/question-import-api";
import { ApiError } from "@/lib/api-client";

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

vi.mock("@/lib/question-import-api", () => ({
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

vi.mock("@/lib/question-import-catalog-api", () => ({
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

  it("delegates 401 Unauthorized history errors to handleError", async () => {
    const authError = new ApiError(401, "Unauthorized");
    mockedGetHistory.mockRejectedValueOnce(authError);

    render(<QuestionImportScreen />);

    await waitFor(() => {
      expect(mockHandleError).toHaveBeenCalledWith(authError);
    });
  });
});
