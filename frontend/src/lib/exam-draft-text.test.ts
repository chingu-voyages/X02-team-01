import { describe, expect, it } from "vitest";
import { persistedDraftText, validEssayDraft } from "./exam-draft-text";

describe("essay draft persistence", () => {
  it("preserves nonblank essay whitespace while normalizing short answers", () => {
    const text = "  One\n\nTwo 😀  ";
    expect(persistedDraftText(text, true)).toBe(text);
    expect(persistedDraftText(text, false)).toBe(text.trim());
    expect(persistedDraftText(" \n\t", true)).toBeNull();
  });
  it("matches the server's Unicode length and invalid-character rules", () => {
    expect(validEssayDraft("😀".repeat(10_000))).toBe(true);
    expect(validEssayDraft("😀".repeat(10_001))).toBe(false);
    expect(validEssayDraft("hello\0")).toBe(false);
    expect(validEssayDraft("\ud800")).toBe(false);
    expect(validEssayDraft(null)).toBe(true);
  });
});
