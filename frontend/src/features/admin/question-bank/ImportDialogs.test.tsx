import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ConfirmationDialog, PublishConfirmationDialog } from "./ImportDialogs";

describe("ImportDialogs", () => {
  afterEach(() => {
    cleanup();
  });

  describe("PublishConfirmationDialog", () => {
    it("confirms bulk publication or keeps questions as drafts", async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onConfirm = vi.fn().mockResolvedValue(undefined);

      render(
        <PublishConfirmationDialog
          count={4}
          busy={false}
          onClose={onClose}
          onConfirm={onConfirm}
        />,
      );

      expect(
        screen.getByRole("heading", {
          name: "Approve and publish 4 questions?",
        }),
      ).toBeTruthy();

      await user.click(screen.getByRole("button", { name: "Keep as Drafts" }));
      expect(onClose).toHaveBeenCalledTimes(1);

      await user.click(
        screen.getByRole("button", { name: "Publish 4 Questions" }),
      );
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  describe("ConfirmationDialog", () => {
    it("renders replacement file details and confirms replacement", async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      const file = new File(["xlsx"], "fixed-bank.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      render(
        <ConfirmationDialog
          action="replace"
          file={file}
          busy={false}
          onClose={onClose}
          onConfirm={onConfirm}
        />,
      );

      expect(
        screen.getByRole("heading", { name: "Replace this import?" }),
      ).toBeTruthy();
      expect(screen.getByText("fixed-bank.xlsx")).toBeTruthy();

      await user.click(
        screen.getByRole("button", { name: "Replace and Validate" }),
      );
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it("renders cancellation warning and confirms cancellation", async () => {
      const user = userEvent.setup();
      const onConfirm = vi.fn().mockResolvedValue(undefined);

      render(
        <ConfirmationDialog
          action="cancel"
          file={null}
          busy={false}
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />,
      );

      expect(
        screen.getByRole("heading", { name: "Cancel this import?" }),
      ).toBeTruthy();

      await user.click(screen.getByRole("button", { name: "Cancel Import" }));
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });
});
