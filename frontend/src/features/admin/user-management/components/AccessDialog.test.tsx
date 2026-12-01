import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import AccessDialog, { AccessError } from "./AccessDialog";

afterEach(cleanup);

describe("AccessDialog", () => {
  it("focuses the cancel button on mount, restores focus on unmount, and closes on Escape", async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();

    const opener = document.createElement("button");
    opener.textContent = "Open dialog";
    document.body.appendChild(opener);
    opener.focus();

    const { unmount } = render(
      <AccessDialog title="Test dialog" busy={false} onCancel={onCancel}>
        <button type="button" data-dialog-cancel onClick={onCancel}>
          Cancel
        </button>
        <button type="button">Confirm</button>
      </AccessDialog>,
    );

    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    expect(cancelBtn).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();

    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("does not close on Escape while busy and traps Tab navigation", async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(
      <AccessDialog title="Busy dialog" busy={true} onCancel={onCancel}>
        <button type="button" data-dialog-cancel onClick={onCancel}>
          Cancel
        </button>
      </AccessDialog>,
    );

    await user.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();

    rerender(
      <AccessDialog title="Active dialog" busy={false} onCancel={onCancel}>
        <button type="button" data-dialog-cancel onClick={onCancel}>
          Cancel
        </button>
        <button type="button">Confirm</button>
      </AccessDialog>,
    );

    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    const confirmBtn = screen.getByRole("button", { name: "Confirm" });
    confirmBtn.focus();

    await user.tab();
    expect(cancelBtn).toHaveFocus();

    await user.tab({ shift: true });
    expect(confirmBtn).toHaveFocus();
  });

  it("renders AccessError as an alert", () => {
    render(<AccessError message="Something went wrong" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
  });
});