import { describe, expect, it } from "vite-plus/test";

import {
  buildPromptCompletionPrompt,
  PROMPT_COMPLETION_MAX_LENGTH,
  sanitizePromptCompletion,
} from "./promptCompletion.ts";

const modelSelection = { instanceId: "codex", model: "gpt-5" } as never;

describe("buildPromptCompletionPrompt", () => {
  it("includes the draft and, when given, the conversation", () => {
    const { prompt } = buildPromptCompletionPrompt({
      cwd: "/repo",
      draft: "Please fix the",
      userMessage: "Why does login fail?",
      assistantReply: "The session cookie expires early.",
      modelSelection,
    });
    expect(prompt).toContain("<<<DRAFT\nPlease fix the\nDRAFT>>>");
    expect(prompt).toContain("Why does login fail?");
    expect(prompt).toContain("The session cookie expires early.");
  });

  it("leaves the conversation out of a new thread's draft", () => {
    const { prompt } = buildPromptCompletionPrompt({
      cwd: "/repo",
      draft: "Add a",
      modelSelection,
    });
    expect(prompt).not.toContain("previous message");
  });
});

describe("sanitizePromptCompletion", () => {
  it("joins on the repeated last word, whole or cut off", () => {
    expect(sanitizePromptCompletion("Please fix the", "the login bug")).toBe(" login bug");
    expect(sanitizePromptCompletion("Please fix the lo", "login bug")).toBe("gin bug");
    expect(sanitizePromptCompletion("Please fix The", "the login bug")).toBe(" login bug");
  });

  it("starts a new word when the model skips the repeated word", () => {
    expect(sanitizePromptCompletion("Also make sure the", "test covers edge cases")).toBe(
      " test covers edge cases",
    );
    expect(sanitizePromptCompletion("Please fix the", " login bug")).toBe(" login bug");
  });

  it("drops a repeat of the draft", () => {
    expect(sanitizePromptCompletion("Please fix the", "Please fix the login bug")).toBe(
      " login bug",
    );
  });

  it("drops a repeat of the draft's last few words", () => {
    expect(sanitizePromptCompletion("Please add a unit test for the", "for the parser")).toBe(
      " parser",
    );
    expect(sanitizePromptCompletion("Please add a unit test for the pa", "for the parser")).toBe(
      "rser",
    );
    expect(sanitizePromptCompletion("Please add a unit test for the ", "For the parser")).toBe(
      "parser",
    );
    expect(sanitizePromptCompletion("Run it for the", "for them all")).toBe("m all");
  });

  it("drops a repeated final sentence even after earlier paragraphs", () => {
    const question = "Why did you skip the checks before each of the last three builds?";
    const draft = `Thanks for the update.\n\nFix the report.\n\n${question}`;
    expect(sanitizePromptCompletion(draft, question)).toBe("");
    expect(sanitizePromptCompletion(draft, `builds? ${question}`)).toBe("");
    expect(sanitizePromptCompletion(draft.slice(0, -1), `builds? ${question}`)).toBe("?");
    expect(sanitizePromptCompletion(draft, `${question} Please check now.`)).toBe(
      " Please check now.",
    );
    expect(sanitizePromptCompletion(`${draft} `, `${question} Please check now.`)).toBe(
      "Please check now.",
    );
  });

  it("keeps a new sentence that only starts like the previous one", () => {
    const draft = "Fix the report. Why did you skip the checks before each build?";
    const next = "Why did you skip the checks before each release?";
    expect(sanitizePromptCompletion(draft, next)).toBe(` ${next}`);
  });

  it("keeps only the missing words when the model finishes a sentence and repeats it", () => {
    const draft = "Fix the report.\n\nWhy did the build ";
    expect(sanitizePromptCompletion(draft, "fail? Why did the build fail?")).toBe("fail?");
    expect(sanitizePromptCompletion(draft, "fail? Why did the tests pass?")).toBe(
      "fail? Why did the tests pass?",
    );
  });

  it("drops the leading space when the draft already ends in one", () => {
    expect(sanitizePromptCompletion("Please fix the ", "  login bug")).toBe("login bug");
  });

  it("drops a last word the model repeats after a draft that ends in a space", () => {
    expect(sanitizePromptCompletion("Run the ", "the full suite")).toBe("full suite");
    expect(sanitizePromptCompletion("Run the ", "theme tests")).toBe("theme tests");
    expect(sanitizePromptCompletion("Run the ", "Run the full suite")).toBe("full suite");
    expect(sanitizePromptCompletion("Run the ", "the")).toBe("");
    expect(sanitizePromptCompletion("Run the ", "the\tfull suite")).toBe("full suite");
    expect(sanitizePromptCompletion("Run the ", "the\nfull suite")).toBe("");
    expect(sanitizePromptCompletion("Test ", "TestRunner with fake timers")).toBe(
      "TestRunner with fake timers",
    );
  });

  it("keeps one line and trims trailing space", () => {
    expect(sanitizePromptCompletion("Please fix the", "the login bug.\nThen run tests  ")).toBe(
      " login bug.",
    );
  });

  it("cuts long text at a word", () => {
    const completion = sanitizePromptCompletion("Write", `Write ${"word ".repeat(60)}`);
    expect(completion.length).toBeLessThanOrEqual(PROMPT_COMPLETION_MAX_LENGTH);
    expect(completion.endsWith("word")).toBe(true);
  });

  it("answers empty for blank output", () => {
    expect(sanitizePromptCompletion("Please fix the", "   ")).toBe("");
    expect(sanitizePromptCompletion("Please fix the", "Please fix the")).toBe("");
    expect(sanitizePromptCompletion("Please fix the", "the")).toBe("");
  });
});
