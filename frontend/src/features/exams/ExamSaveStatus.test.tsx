import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExamSaveStatus from "./ExamSaveStatus";
import type { ExamSaveState } from "@/lib/exam-save-queue";

afterEach(cleanup);
function state(status: ExamSaveState["status"], pendingCount = 0): ExamSaveState {
  return { status, pendingCount, error: status === "error" ? new Error("Network") : null };
}
const errorMessage = "Your latest changes are still on this page.";
describe("ExamSaveStatus", () => {
  it("uses one polite live region and never claims pending changes are saved", () => {
    const props = { errorMessage, canRetry: true, disabled: false, onRetry: vi.fn() };
    const { rerender } = render(<ExamSaveStatus {...props} state={state("idle")} />);
    expect(screen.getByRole("status")).toHaveTextContent("Autosave on");
    for (const status of ["pending", "saving"] as const) {
      rerender(<ExamSaveStatus {...props} state={state(status, 1)} />);
      expect(screen.getByRole("status")).toHaveTextContent("Saving progress");
      expect(screen.queryByText("Progress saved", { exact: true })).not.toBeInTheDocument();
    }
    rerender(<ExamSaveStatus {...props} state={state("saved")} />);
    expect(screen.getByRole("status")).toHaveTextContent("Progress saved");
  });
  it("announces a failure and exposes an accessible keyboard retry", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    render(<ExamSaveStatus state={state("error", 1)} errorMessage={errorMessage} canRetry disabled={false} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Changes not saved");
    expect(screen.getByRole("alert")).toHaveTextContent(errorMessage);
    await user.tab();
    expect(screen.getByRole("button", { name: "Retry saving" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
  it("does not offer a blind retry on a conflict and disables retry during submission", () => {
    const props = { state: state("error", 1), errorMessage, onRetry: vi.fn() };
    const { rerender } = render(<ExamSaveStatus {...props} canRetry={false} disabled={false} />);
    expect(screen.queryByRole("button", { name: "Retry saving" })).not.toBeInTheDocument();
    rerender(<ExamSaveStatus {...props} canRetry disabled />);
    expect(screen.getByRole("button", { name: "Retry saving" })).toBeDisabled();
  });
});

describe("Save and leave action", () => {
  it("supports keyboard activation and distinguishes leaving from submission", async () => {
    const user = userEvent.setup();
    const onLeave = vi.fn();
    render(<ExamSaveStatus state={state("idle")} errorMessage="" canRetry={false} disabled={false} onRetry={vi.fn()} onLeave={onLeave} canLeave />);
    expect(screen.getByText("Take a break and continue later without submitting your exam.")).toHaveClass("sr-only");
    expect(screen.getByRole("button", { name: "Save and leave" })).toHaveAccessibleDescription(
      "Take a break and continue later without submitting your exam.",
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Save and leave" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("disables the leave action while leaving or submitting and announces failure", () => {
    const props = { state: state("saving", 1), errorMessage: "", canRetry: false, onRetry: vi.fn(), onLeave: vi.fn() };
    const { rerender } = render(<ExamSaveStatus {...props} disabled={false} canLeave={false} isLeaving />);
    expect(screen.getByRole("button", { name: "Saving and leaving…" })).toBeDisabled();
    rerender(<ExamSaveStatus {...props} disabled canLeave leaveError="Your changes are not saved yet." />);
    expect(screen.getByRole("button", { name: "Save and leave" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Your changes are not saved yet.");
  });
});

describe("Compact save controls", () => {
  it("removes the instructional banner without hiding routine save status", () => {
    render(<ExamSaveStatus state={state("idle")} errorMessage="" canRetry={false} disabled={false} onRetry={vi.fn()} onLeave={vi.fn()} canLeave />);
    const controls = screen.getByRole("group", { name: "Exam save controls" });
    for (const token of ["rounded-xl", "border", "bg-white", "px-4", "py-3"]) {
      expect(controls).not.toHaveClass(token);
    }
    expect(screen.queryByText("Your drafts and question position save automatically.")).not.toBeInTheDocument();
    expect(screen.queryByText("Drafts and question position are saved separately from answer submission.")).not.toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("status")).toHaveTextContent("Autosave on");
    expect(screen.getByRole("button", { name: "Save and leave" })).toHaveClass("min-h-11");
  });

  it("retains pending-device-backup feedback and does not claim a server save", () => {
    const props = { state: state("saving", 1), errorMessage: "", canRetry: false, disabled: false, onRetry: vi.fn() };
    const { rerender } = render(<ExamSaveStatus {...props} deviceCopySaved />);
    expect(screen.getByText("Pending changes backed up on this device.")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Saving progress");
    expect(screen.queryByText("Progress saved", { exact: true })).not.toBeInTheDocument();
    rerender(<ExamSaveStatus {...props} deviceCopySaved={false} />);
    expect(screen.getByText("Device backup unavailable. Keep this page open until Progress saved appears.")).toBeVisible();
    rerender(<ExamSaveStatus {...props} state={state("saved")} deviceCopySaved={false} />);
    expect(screen.queryByText(/Device backup unavailable/)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Progress saved");
  });

  it("keeps recovery errors and the device-copy review action available", async () => {
    const user = userEvent.setup();
    const onReviewDeviceCopy = vi.fn();
    const props = { state: state("saved"), errorMessage: "", canRetry: false, disabled: false, onRetry: vi.fn(), onReviewDeviceCopy };
    const { rerender } = render(<ExamSaveStatus {...props} recoveryError="Reconnect to review your device copy." />);
    expect(screen.getByText("Reconnect to review your device copy.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Review device copy" }));
    expect(onReviewDeviceCopy).toHaveBeenCalledTimes(1);
    rerender(<ExamSaveStatus {...props} disabled />);
    expect(screen.getByRole("button", { name: "Review device copy" })).toBeDisabled();
  });
});
