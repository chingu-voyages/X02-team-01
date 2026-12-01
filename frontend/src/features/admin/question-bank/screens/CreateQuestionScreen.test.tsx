import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CreateQuestionScreen from "./CreateQuestionScreen";
import { getAdminQuestionCategories } from "@/features/admin/catalog/api/admin-catalog-api";
import { createManagedQuestion } from "@/features/admin/question-bank/api/admin-question-api";
import { ApiError } from "@/shared/api/api-client";

const { mockHandleError, mockPush } = vi.hoisted(() => ({
  mockHandleError: vi.fn(),
  mockPush: vi.fn(),
}));

let mockSession = {
  token: "admin-token" as string | null,
  role: "administrator" as string | null,
  ready: true,
  handleError: mockHandleError,
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/features/auth/AuthProvider", () => ({
  useDemoSession: () => mockSession,
}));

vi.mock("@/features/admin/catalog/api/admin-catalog-api", () => ({
  getAdminQuestionCategories: vi.fn(),
}));

vi.mock("@/features/admin/question-bank/api/admin-question-api", () => ({
  createManagedQuestion: vi.fn(),
  uploadManagedQuestionImage: vi.fn(),
  replaceManagedQuestionImage: vi.fn(),
  removeManagedQuestionImage: vi.fn(),
}));

const mockedGetCategories = vi.mocked(getAdminQuestionCategories);
const mockedCreateQuestion = vi.mocked(createManagedQuestion);

describe("CreateQuestionScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = {
      token: "admin-token",
      role: "administrator",
      ready: true,
      handleError: mockHandleError,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it("blocks learner sessions immediately with AdminAccessDenied", () => {
    mockSession = {
      token: "learner-token",
      role: "learner",
      ready: true,
      handleError: mockHandleError,
    };

    render(<CreateQuestionScreen />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "You don't have access to this page",
      }),
    ).toBeTruthy();
    expect(mockedGetCategories).not.toHaveBeenCalled();
  });

  it("renders empty catalog prompt with link to /admin/catalog when no categories exist", async () => {
    mockedGetCategories.mockResolvedValue([]);

    render(<CreateQuestionScreen />);

    expect(await screen.findByText("No categories available yet")).toBeTruthy();

    const catalogLink = screen.getByRole("link", {
      name: "Create a category in the admin catalog",
    });
    expect(catalogLink.getAttribute("href")).toBe("/admin/catalog");
  });

  it("retries loading categories after an error and renders AdminQuestionForm once loaded", async () => {
    const user = userEvent.setup();
    mockedGetCategories
      .mockRejectedValueOnce(new ApiError(503, "Unavailable"))
      .mockResolvedValueOnce([
        {
          id: "cat-1",
          certification_id: "cert-1",
          certification_name: "AWS Cloud Practitioner",
          name: "Security",
          available_question_count: 0,
        },
      ]);
    mockedCreateQuestion.mockResolvedValue({
      question_id: "new-q-1",
      question_version_id: "v-1",
      version_number: 1,
      review_status: "pending",
      publication_status: "draft",
    });

    render(<CreateQuestionScreen />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Unable to load certification/category options.",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("heading", { name: "Create Question" }),
    ).toBeTruthy();
  });
});
