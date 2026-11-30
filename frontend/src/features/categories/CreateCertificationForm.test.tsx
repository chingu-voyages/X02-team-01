import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import CreateCertificationForm from "./CreateCertificationForm";

describe("CreateCertificationForm", () => {
  const onValidationError = vi.fn();
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const onCancel = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("validates required fields and threshold bounds before submitting", async () => {
    const user = userEvent.setup();

    render(
      <CreateCertificationForm
        saving={false}
        onValidationError={onValidationError}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Create Certification" }),
    );

    expect(onValidationError).toHaveBeenCalledWith(
      "Enter a certification name, code, and passing threshold from 0–100.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits trimmed certification payload with parsed threshold and feedback mode", async () => {
    const user = userEvent.setup();

    render(
      <CreateCertificationForm
        saving={false}
        onValidationError={onValidationError}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    await user.type(
      screen.getByPlaceholderText("Professional Scrum Master I"),
      "  AWS Solutions Architect  ",
    );
    await user.type(screen.getByPlaceholderText("PSM-I"), "  SAA-C03  ");

    const thresholdInput = screen.getByLabelText(/Passing Threshold/i);
    await user.clear(thresholdInput);
    await user.type(thresholdInput, "72");

    await user.selectOptions(
      screen.getByLabelText(/Feedback Mode/i),
      "deferred",
    );

    await user.click(
      screen.getByRole("button", { name: "Create Certification" }),
    );

    expect(onValidationError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "AWS Solutions Architect",
      code: "SAA-C03",
      passing_threshold_pct: 72,
      feedback_mode: "deferred",
    });
  });

  it("calls onCancel and disables buttons while saving", async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <CreateCertificationForm
        saving={false}
        onValidationError={onValidationError}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <CreateCertificationForm
        saving
        onValidationError={onValidationError}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    const submitButton = screen.getByRole("button", {
      name: "Creating...",
    }) as HTMLButtonElement;
    const cancelButton = screen.getByRole("button", {
      name: "Cancel",
    }) as HTMLButtonElement;

    expect(submitButton.disabled).toBe(true);
    expect(cancelButton.disabled).toBe(true);
  });
});