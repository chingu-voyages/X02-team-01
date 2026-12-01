import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import CreateCategoryForm from "./CreateCategoryForm";
import type { AdminCertification } from "@/features/admin/catalog/types/admin-catalog-api.types";

const certifications: AdminCertification[] = [
  {
    id: "cert-1",
    name: "AWS Cloud Practitioner",
    code: "CLF-C02",
    passing_threshold_pct: 70,
    feedback_mode: "immediate",
    is_published: true,
  },
  {
    id: "cert-2",
    name: "AWS Solutions Architect",
    code: "SAA-C03",
    passing_threshold_pct: 72,
    feedback_mode: "deferred",
    is_published: false,
  },
];

describe("CreateCategoryForm", () => {
  const onValidationError = vi.fn();
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const onCancel = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("validates that category name is non-empty before submitting", async () => {
    const user = userEvent.setup();

    render(
      <CreateCategoryForm
        certifications={certifications}
        defaultCertificationId="cert-1"
        saving={false}
        onValidationError={onValidationError}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create Category" }));

    expect(onValidationError).toHaveBeenCalledWith(
      "Select a certification and enter a category name.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits selected certification_id and trimmed category name", async () => {
    const user = userEvent.setup();

    render(
      <CreateCategoryForm
        certifications={certifications}
        defaultCertificationId="cert-1"
        saving={false}
        onValidationError={onValidationError}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    await user.selectOptions(
      screen.getByLabelText(/Certification/i),
      "cert-2",
    );
    await user.type(
      screen.getByPlaceholderText("Scrum Fundamentals"),
      "  IAM & Security  ",
    );

    await user.click(screen.getByRole("button", { name: "Create Category" }));

    expect(onValidationError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      certification_id: "cert-2",
      name: "IAM & Security",
    });
  });

  it("calls onCancel and disables inputs while saving", async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <CreateCategoryForm
        certifications={certifications}
        defaultCertificationId="cert-1"
        saving={false}
        onValidationError={onValidationError}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <CreateCategoryForm
        certifications={certifications}
        defaultCertificationId="cert-1"
        saving
        onValidationError={onValidationError}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    expect(
      (screen.getByRole("button", { name: "Creating..." }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});