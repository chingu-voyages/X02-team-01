import { describe, expect, it } from "vitest";
import {
  buildQuestionDraftPayload,
  validateQuestionDraft,
  type QuestionDraftFields,
  type QuestionDraftMedia,
} from "./questionDraft";

function draft(
  overrides: Partial<QuestionDraftFields> = {},
): QuestionDraftFields {
  return {
    categoryId: "cat-1",
    difficulty: "medium",
    questionText: " Which service? ",
    questionType: "multiple_choice",
    allowsMultipleAnswers: false,
    explanation: " Explanation. ",
    options: [
      { id: "a", text: " Correct ", isCorrect: true },
      { id: "b", text: " Incorrect ", isCorrect: false },
      { id: "c", text: "   ", isCorrect: false },
    ],
    expectedAnswer: " Model answer ",
    rubric: [
      { id: "r1", name: " Accuracy ", points: "3" },
      { id: "r2", name: " Clarity ", points: "2" },
      { id: "r3", name: " ", points: "99" },
    ],
    criteriaMarkdown: " Criteria ",
    ...overrides,
  };
}

const noMedia: QuestionDraftMedia = {
  selectedImage: null,
  removeExistingImage: false,
  imageAltText: "",
};

const existingImage = {
  id: "img-1",
  question_version_id: "version-1",
  position: 1,
  alt_text: "Original description",
  media_type: "image/png" as const,
  url: null,
};

describe("validateQuestionDraft", () => {
  it("allows short answers without a model answer", () => {
    expect(
      validateQuestionDraft(
        draft({ questionType: "short_answer", expectedAnswer: " " }),
        noMedia,
      ),
    ).toEqual({});
  });

  it("still requires a rubric for short answers", () => {
    expect(
      validateQuestionDraft(
        draft({
          questionType: "short_answer",
          expectedAnswer: "",
          rubric: [],
        }),
        noMedia,
      ),
    ).toEqual({
      rubric: "Add at least one scoring criterion.",
    });
  });

  it("accepts a valid question without an optional image", () => {
    expect(validateQuestionDraft(draft(), noMedia)).toEqual({});
  });

  it("reports missing required fields", () => {
    expect(
      validateQuestionDraft(
        draft({ categoryId: "", questionText: " ", explanation: "" }),
        noMedia,
      ),
    ).toEqual({
      category: "Select a certification and category.",
      questionText: "Question text is required.",
      explanation: "Explanation / feedback is required.",
    });
  });

  it("requires at least two nonblank options", () => {
    expect(
      validateQuestionDraft(draft({ options: [draft().options[0]] }), noMedia)
        .options,
    ).toBe("Enter at least two answer options.");
  });

  it("requires a correct answer", () => {
    const options = draft().options.map((option) => ({
      ...option,
      isCorrect: false,
    }));
    expect(validateQuestionDraft(draft({ options }), noMedia).options).toBe(
      "Select at least one correct answer.",
    );
  });

  it("distinguishes single-select and multiple-select answers", () => {
    const options = draft().options.slice(0, 2).map((option) => ({
      ...option,
      isCorrect: true,
    }));
    expect(validateQuestionDraft(draft({ options }), noMedia).options).toBe(
      "Single-select questions require exactly one correct answer.",
    );
    expect(
      validateQuestionDraft(draft({ options, allowsMultipleAnswers: true }), noMedia),
    ).toEqual({});
  });

  it.each(["essay"] as const)("requires an answer and rubric for %s", (questionType) => {
    expect(
      validateQuestionDraft(
        draft({ questionType, expectedAnswer: " ", rubric: [] }),
        noMedia,
      ),
    ).toEqual({
      expectedAnswer: "Expected answer is required for written questions.",
      rubric: "Add at least one scoring criterion.",
    });
  });

  it.each(["0", "-1", "1.5", "abc", ""])("rejects invalid rubric points: %s", (points) => {
    expect(
      validateQuestionDraft(
        draft({
          questionType: "essay",
          rubric: [{ id: "r1", name: "Accuracy", points }],
        }),
        noMedia,
      ).rubric,
    ).toBe("Criterion points must be whole positive numbers.");
  });

  it("requires alt text for a selected image", () => {
    const selectedImage = new File(["image"], "diagram.png", { type: "image/png" });
    expect(
      validateQuestionDraft(draft(), { ...noMedia, selectedImage }).image,
    ).toBe("Alt text is required when a question has an image.");
    expect(
      validateQuestionDraft(draft(), {
        ...noMedia, selectedImage, imageAltText: "Diagram",
      }),
    ).toEqual({});
  });

  it("preserves the existing image alt-text and removal rules", () => {
    expect(
      validateQuestionDraft(draft(), {
        ...noMedia, existingImage, imageAltText: "Changed",
      }).image,
    ).toBe("Choose a replacement image to update its alt text.");
    expect(
      validateQuestionDraft(draft(), {
        ...noMedia, existingImage, imageAltText: existingImage.alt_text,
      }),
    ).toEqual({});
    expect(
      validateQuestionDraft(draft(), {
        ...noMedia, existingImage, removeExistingImage: true,
      }),
    ).toEqual({});
  });
});

describe("buildQuestionDraftPayload", () => {
  it.each([true, false])(
    "preserves short-answer AI assistance preference: %s",
    (enabled) => {
      expect(
        buildQuestionDraftPayload(
          draft({
            questionType: "short_answer",
            aiAssistanceEnabled: enabled,
          }),
        ),
      ).toMatchObject({
        ai_assistance_enabled: enabled,
      });
    },
  );

  it.each(["essay", "multiple_choice"] as const)(
    "does not send AI assistance for %s",
    (questionType) => {
      expect(
        buildQuestionDraftPayload(
          draft({
            questionType,
            aiAssistanceEnabled: true,
          }),
        ),
      ).not.toHaveProperty("ai_assistance_enabled");
    },
  );

  it("normalizes an absent short-answer model answer to null", () => {
    expect(
      buildQuestionDraftPayload(
        draft({ questionType: "short_answer", expectedAnswer: " " }),
      ),
    ).toMatchObject({
      expected_answer: null,
      max_points: 5,
    });
  });

  it("trims multiple-choice fields and excludes written-answer fields", () => {
    expect(buildQuestionDraftPayload(draft())).toEqual({
      category_id: "cat-1",
      difficulty: "medium",
      question_text: "Which service?",
      question_type: "multiple_choice",
      allows_multiple_answers: false,
      explanation: "Explanation.",
      options: [
        { option_text: "Correct", is_correct: true },
        { option_text: "Incorrect", is_correct: false },
      ],
      expected_answer: null,
      max_points: null,
      rubric: null,
      criteria_markdown: null,
    });
  });

  it.each(["essay", "short_answer"] as const)("builds a %s payload with rubric totals", (questionType) => {
    expect(
      buildQuestionDraftPayload(draft({ questionType, allowsMultipleAnswers: true })),
    ).toEqual({
      category_id: "cat-1",
      difficulty: "medium",
      question_text: "Which service?",
      question_type: questionType,
      allows_multiple_answers: false,
      explanation: "Explanation.",
      options: [],
      expected_answer: "Model answer",
      max_points: 5,
      rubric: [{ name: "Accuracy", points: 3 }, { name: "Clarity", points: 2 }],
      criteria_markdown: "Criteria",
    });
  });

  it("normalizes empty optional values to null", () => {
    expect(
      buildQuestionDraftPayload(
        draft({ categoryId: "", questionType: "essay", explanation: " ", criteriaMarkdown: " " }),
      ),
    ).toMatchObject({ category_id: null, explanation: null, criteria_markdown: null });
  });
});
