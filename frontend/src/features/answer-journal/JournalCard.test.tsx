import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { formatJournalDate } from "@/lib/journal";
import { journalEntry } from "@/lib/journal.fixture";

import JournalCard from "./JournalCard";

afterEach(cleanup);

describe("JournalCard", () => {
  it("renders compact metadata, review link, and status badge", () => {
    render(
      <ul>
        <JournalCard
          entry={journalEntry}
          offset={20}
          busy={false}
          removal={null}
          onRemove={vi.fn()}
          onCancel={vi.fn()}
        />
      </ul>,
    );

    const article = screen.getByRole("article", {
      name: journalEntry.preview,
    });
    expect(article).toHaveTextContent(`Q${journalEntry.position}`);
    expect(article).toHaveTextContent(`of ${journalEntry.question_count}`);
    expect(article).toHaveTextContent("Multiple choice");
    expect(article).toHaveTextContent(journalEntry.source_exam_name);
    expect(article).toHaveTextContent("Incorrect");

    const times = article.querySelectorAll("time");
    expect(times).toHaveLength(2);
    expect(times[0]).toHaveTextContent(
      formatJournalDate(journalEntry.submitted_at),
    );
    expect(times[1]).toHaveTextContent(
      formatJournalDate(journalEntry.saved_at),
    );

    const reviewLink = screen.getByRole("link", {
      name: `Review question ${journalEntry.position} from ${journalEntry.source_exam_name}, completed ${formatJournalDate(journalEntry.submitted_at)}`,
    });
    expect(reviewLink).toHaveAttribute(
      "href",
      `/exams/${journalEntry.attempt_id}/review/questions/${journalEntry.question_version_id}?from=journal&journalOffset=20`,
    );
  });

  it("hides certification pill when certification_name is empty", () => {
    render(
      <ul>
        <JournalCard
          entry={{ ...journalEntry, certification_name: "" }}
          offset={0}
          busy={false}
          removal={null}
          onRemove={vi.fn()}
          onCancel={vi.fn()}
        />
      </ul>,
    );

    expect(
      screen.queryByText(journalEntry.certification_name),
    ).not.toBeInTheDocument();
  });

  it("manages confirmation focus, cancellation, and removal submission", async () => {
    const onRemove = vi.fn();
    const onCancel = vi.fn();
    const user = userEvent.setup();

    render(
      <ul>
        <JournalCard
          entry={journalEntry}
          offset={0}
          busy={false}
          removal={null}
          onRemove={onRemove}
          onCancel={onCancel}
        />
      </ul>,
    );

    const removeTrigger = screen.getByRole("button", {
      name: `Remove question ${journalEntry.position} from journal`,
    });
    expect(removeTrigger).toHaveAttribute("aria-expanded", "false");

    await user.click(removeTrigger);
    expect(removeTrigger).toHaveAttribute("aria-expanded", "true");

    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    expect(document.activeElement).toBe(cancelBtn);

    await user.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("region", { name: "Confirm removal" }),
    ).not.toBeInTheDocument();
    expect(document.activeElement).toBe(removeTrigger);

    await user.click(removeTrigger);
    await user.click(
      screen.getByRole("button", { name: "Remove saved question" }),
    );
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("displays pending and error states inside the confirmation panel", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ul>
        <JournalCard
          entry={journalEntry}
          offset={0}
          busy={false}
          removal={null}
          onRemove={vi.fn()}
          onCancel={vi.fn()}
        />
      </ul>,
    );

    await user.click(
      screen.getByRole("button", {
        name: `Remove question ${journalEntry.position} from journal`,
      }),
    );

    rerender(
      <ul>
        <JournalCard
          entry={journalEntry}
          offset={0}
          busy={true}
          removal={{
            id: journalEntry.id,
            pending: true,
            error: null,
          }}
          onRemove={vi.fn()}
          onCancel={vi.fn()}
        />
      </ul>,
    );

    expect(screen.getByRole("button", { name: "Removing..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    rerender(
      <ul>
        <JournalCard
          entry={journalEntry}
          offset={0}
          busy={false}
          removal={{
            id: journalEntry.id,
            pending: false,
            error: "Could not remove entry.",
          }}
          onRemove={vi.fn()}
          onCancel={vi.fn()}
        />
      </ul>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not remove entry.",
    );
  });
});
