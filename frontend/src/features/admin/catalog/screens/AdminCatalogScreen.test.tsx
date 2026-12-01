import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AdminCatalogScreen from "./AdminCatalogScreen";
import {
  createAdminCategory,
  createAdminCertification,
  getAdminCategories,
  getAdminCertifications,
  setAdminCategoryPublication,
  setAdminCertificationPublication,
} from "@/features/admin/catalog/api/admin-catalog-api";
import { ApiError } from "@/shared/api/api-client";
import type {
  AdminCategory,
  AdminCertification,
} from "@/features/admin/catalog/types/admin-catalog-api.types";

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

vi.mock("@/features/admin/catalog/api/admin-catalog-api", () => ({
  getAdminCertifications: vi.fn(),
  getAdminCategories: vi.fn(),
  createAdminCertification: vi.fn(),
  createAdminCategory: vi.fn(),
  setAdminCertificationPublication: vi.fn(),
  setAdminCategoryPublication: vi.fn(),
}));

const mockedGetCertifications = vi.mocked(getAdminCertifications);
const mockedGetCategories = vi.mocked(getAdminCategories);
const mockedCreateCertification = vi.mocked(createAdminCertification);
const mockedCreateCategory = vi.mocked(createAdminCategory);
const mockedSetCertPublication = vi.mocked(setAdminCertificationPublication);
const mockedSetCatPublication = vi.mocked(setAdminCategoryPublication);

const sampleCertification: AdminCertification = {
  id: "cert-1",
  name: "AWS Cloud Practitioner",
  code: "CLF-C02",
  passing_threshold_pct: 70,
  feedback_mode: "immediate",
  is_published: false,
};

const sampleCategory: AdminCategory = {
  id: "cat-1",
  certification_id: "cert-1",
  certification_name: "AWS Cloud Practitioner",
  name: "Cloud Concepts",
  is_published: false,
};

describe("AdminCatalogScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = {
      token: "admin-token",
      role: "administrator",
      ready: true,
      handleError: mockHandleError,
    };

    mockedGetCertifications.mockResolvedValue([sampleCertification]);
    mockedGetCategories.mockResolvedValue([sampleCategory]);
    mockedCreateCertification.mockResolvedValue(sampleCertification);
    mockedCreateCategory.mockResolvedValue(sampleCategory);
    mockedSetCertPublication.mockResolvedValue({
      ...sampleCertification,
      is_published: true,
    });
    mockedSetCatPublication.mockResolvedValue({
      ...sampleCategory,
      is_published: true,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders session check state before auth is ready", () => {
    mockSession = {
      token: null,
      role: null,
      ready: false,
      handleError: mockHandleError,
    };

    render(<AdminCatalogScreen />);

    expect(screen.getByRole("status").textContent).toBe("Checking session...");
    expect(mockedGetCertifications).not.toHaveBeenCalled();
  });

  it("isolates pending publication and catalog data across sessions", async () => {
    const user = userEvent.setup();
    let rejectPublication!: (error: Error) => void;
    mockedSetCertPublication.mockReturnValueOnce(new Promise((_, reject) => {
      rejectPublication = reject;
    }));
    const { rerender } = render(<AdminCatalogScreen />);
    await screen.findByRole("heading", { name: sampleCertification.name });
    await user.click(screen.getByRole("button", { name: "Publish Certification" }));
    expect(screen.getByRole("button", { name: "Category" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
    expect(mockedSetCertPublication).toHaveBeenCalledTimes(1);

    mockedGetCertifications.mockResolvedValueOnce([]);
    mockedGetCategories.mockResolvedValueOnce([]);
    mockSession = { ...mockSession, token: "new-admin-token" };
    rerender(<AdminCatalogScreen />);
    expect(screen.queryByRole("heading", { name: sampleCertification.name })).toBeNull();
    await screen.findByText("No certifications exist yet");
    await act(async () => rejectPublication(new ApiError(401, "Expired")));
    expect(mockHandleError).not.toHaveBeenCalled();
    expect(screen.getByText("No certifications exist yet")).toBeTruthy();
  });

  it("renders empty state, disables header button while form is open, and clears errors on cancel", async () => {
    const user = userEvent.setup();
    mockedGetCertifications.mockResolvedValue([]);
    mockedGetCategories.mockResolvedValue([]);

    render(<AdminCatalogScreen />);

    expect(await screen.findByText("No certifications exist yet")).toBeTruthy();

    const categoryButton = screen.getByRole("button", {
      name: "Category",
    }) as HTMLButtonElement;
    const certButton = screen.getByRole("button", {
      name: "Certification",
    }) as HTMLButtonElement;

    expect(categoryButton.disabled).toBe(true);
    expect(certButton.disabled).toBe(false);

    await user.click(
      screen.getByRole("button", { name: "Create First Certification" }),
    );
    expect(
      screen.getByRole("heading", { name: "New Certification" }),
    ).toBeTruthy();
    expect(certButton.disabled).toBe(true);

    // Trigger validation error then dismiss the form
    await user.click(
      screen.getByRole("button", { name: "Create Certification" }),
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "Enter a certification name, code, and passing threshold from 0–100.",
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.queryByRole("heading", { name: "New Certification" }),
    ).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(certButton.disabled).toBe(false);
  });

  it("creates a certification and reloads the catalog", async () => {
    const user = userEvent.setup();

    render(<AdminCatalogScreen />);

    await screen.findByRole("heading", { name: "AWS Cloud Practitioner" });

    await user.click(screen.getByRole("button", { name: "Certification" }));
    await user.type(
      screen.getByPlaceholderText("Professional Scrum Master I"),
      "AWS Security",
    );
    await user.type(screen.getByPlaceholderText("PSM-I"), "SCS-C02");
    await user.click(
      screen.getByRole("button", { name: "Create Certification" }),
    );

    await waitFor(() => {
      expect(mockedCreateCertification).toHaveBeenCalledWith("admin-token", {
        name: "AWS Security",
        code: "SCS-C02",
        passing_threshold_pct: 70,
        feedback_mode: "immediate",
      });
    });
    expect(mockedGetCertifications).toHaveBeenCalledTimes(2);
  });

  it("creates a category and reloads the catalog", async () => {
    const user = userEvent.setup();

    render(<AdminCatalogScreen />);

    await screen.findByRole("heading", { name: "AWS Cloud Practitioner" });

    await user.click(screen.getByRole("button", { name: "Category" }));
    await user.type(
      screen.getByPlaceholderText("Scrum Fundamentals"),
      "Billing & Pricing",
    );
    await user.click(screen.getByRole("button", { name: "Create Category" }));

    await waitFor(() => {
      expect(mockedCreateCategory).toHaveBeenCalledWith("admin-token", {
        certification_id: "cert-1",
        name: "Billing & Pricing",
      });
    });
    expect(mockedGetCategories).toHaveBeenCalledTimes(2);
  });

  it("toggles certification and category publication states", async () => {
    const user = userEvent.setup();

    render(<AdminCatalogScreen />);

    await screen.findByRole("heading", { name: "AWS Cloud Practitioner" });

    await user.click(
      screen.getByRole("button", { name: "Publish Certification" }),
    );
    await waitFor(() => {
      expect(mockedSetCertPublication).toHaveBeenCalledWith(
        "admin-token",
        "cert-1",
        true,
      );
    });

    await user.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => {
      expect(mockedSetCatPublication).toHaveBeenCalledWith(
        "admin-token",
        "cat-1",
        true,
      );
    });
  });

  it("shows conflict errors inline and delegates 401 errors to handleError", async () => {
    const user = userEvent.setup();
    mockedCreateCertification.mockRejectedValueOnce(
      new ApiError(409, "Conflict"),
    );

    render(<AdminCatalogScreen />);

    await screen.findByRole("heading", { name: "AWS Cloud Practitioner" });

    await user.click(screen.getByRole("button", { name: "Certification" }));
    await user.type(
      screen.getByPlaceholderText("Professional Scrum Master I"),
      "Duplicate Cert",
    );
    await user.type(screen.getByPlaceholderText("PSM-I"), "CLF-C02");
    await user.click(
      screen.getByRole("button", { name: "Create Certification" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("That name or code is already in use.");

    const authError = new ApiError(401, "Unauthorized");
    mockedSetCertPublication.mockRejectedValueOnce(authError);

    await user.click(
      screen.getByRole("button", { name: "Publish Certification" }),
    );
    await waitFor(() => {
      expect(mockHandleError).toHaveBeenCalledWith(authError);
    });
  });

  it("renders error view and retries loading catalog", async () => {
    const user = userEvent.setup();
    mockedGetCertifications
      .mockRejectedValueOnce(new ApiError(503, "Service Unavailable"))
      .mockResolvedValueOnce([sampleCertification]);

    render(<AdminCatalogScreen />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Unable to load the admin catalog.");

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("heading", { name: "AWS Cloud Practitioner" }),
    ).toBeTruthy();
  });
});
