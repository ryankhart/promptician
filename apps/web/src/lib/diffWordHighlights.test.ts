import type { Element, ElementContent, Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it, vi } from "vite-plus/test";

import { applyDiffWordHighlights, computeDiffWordHighlights } from "./diffWordHighlights";

const wordDiff = vi.hoisted(() => ({
  abort: false,
  lastOptions: undefined as unknown,
  // Simulated time each comparison takes, in milliseconds.
  costMs: 0,
  clockMs: 0,
}));
vi.mock(import("diff"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    diffWordsWithSpace: ((before: string, after: string, options?: object) => {
      wordDiff.lastOptions = options;
      if (wordDiff.costMs > 0) {
        wordDiff.clockMs += wordDiff.costMs;
        vi.setSystemTime(wordDiff.clockMs);
      }
      return wordDiff.abort ? undefined : actual.diffWordsWithSpace(before, after, options);
    }) as typeof actual.diffWordsWithSpace,
  };
});

function changedWords(code: string) {
  const lines = code.split("\n");
  return [...computeDiffWordHighlights(code)].map(([index, highlight]) => ({
    line: index,
    kind: highlight.kind,
    words: highlight.ranges.map((range) => lines[index]!.slice(range.start, range.end)),
  }));
}

/** Builds the pre > code > line > token shape the chat highlighter produces. */
function highlightedRoot(code: string): Root {
  const lines: ElementContent[] = code.split("\n").map((line): Element => ({
    type: "element",
    tagName: "span",
    properties: { className: ["line"] },
    children: [
      {
        type: "element",
        tagName: "span",
        properties: {},
        children: [{ type: "text", value: line.slice(0, 1) }],
      },
      {
        type: "element",
        tagName: "span",
        properties: {},
        children: [{ type: "text", value: line.slice(1) }],
      },
    ],
  }));
  return {
    type: "root",
    children: [
      {
        type: "element",
        tagName: "pre",
        properties: {},
        children: [
          {
            type: "element",
            tagName: "code",
            properties: {},
            children: lines.flatMap((line, index) =>
              index === 0 ? [line] : [{ type: "text" as const, value: "\n" }, line],
            ),
          },
        ],
      },
    ],
  };
}

describe("computeDiffWordHighlights", () => {
  it("marks only the words that changed in a long edited line", () => {
    const code = [
      "- One final report, short enough to scan: outcome first, then what needs me in bold.",
      "+ One final report, short enough to scan in about 10 seconds: outcome first, then what needs me in bold.",
    ].join("\n");

    expect(changedWords(code)).toEqual([
      { line: 1, kind: "addition", words: ["in about 10 seconds"] },
    ]);
  });

  it("marks words on both sides of a swap", () => {
    const code = ["-use high effort.", "+use xhigh effort."].join("\n");

    expect(changedWords(code)).toEqual([
      { line: 0, kind: "deletion", words: ["high"] },
      { line: 1, kind: "addition", words: ["xhigh"] },
    ]);
  });

  it("pairs a run of removed lines with the added lines that follow, in order", () => {
    const code = [" context", "-alpha one", "-beta two", "+alpha 1", "+beta 2", " context"].join(
      "\n",
    );

    expect(changedWords(code)).toEqual([
      { line: 1, kind: "deletion", words: ["one"] },
      { line: 3, kind: "addition", words: ["1"] },
      { line: 2, kind: "deletion", words: ["two"] },
      { line: 4, kind: "addition", words: ["2"] },
    ]);
  });

  it("pairs across a no-newline marker", () => {
    const code = [
      "-use low effort",
      "\\ No newline at end of file",
      "+use high effort",
      "\\ No newline at end of file",
    ].join("\n");

    expect(changedWords(code)).toEqual([
      { line: 0, kind: "deletion", words: ["low"] },
      { line: 2, kind: "addition", words: ["high"] },
    ]);
  });

  it("bounds each comparison and leaves the line plain when it gives up", () => {
    const code = ["-use high effort.", "+use xhigh effort."].join("\n");
    wordDiff.abort = true;
    try {
      expect(changedWords(code)).toEqual([]);
    } finally {
      wordDiff.abort = false;
    }
    expect(wordDiff.lastOptions).toMatchObject({ timeout: expect.any(Number) });
  });

  it("shares one time budget across a fence and leaves later pairs plain", () => {
    const code = [
      "-use high effort.",
      "+use xhigh effort.",
      " context",
      "-alpha one",
      "+alpha 1",
      " context",
      "-beta two",
      "+beta 2",
    ].join("\n");
    vi.useFakeTimers();
    vi.setSystemTime(0);
    wordDiff.clockMs = 0;
    wordDiff.costMs = 30;
    try {
      expect(changedWords(code).map(({ line }) => line)).toEqual([0, 1, 3, 4]);
    } finally {
      wordDiff.costMs = 0;
      vi.useRealTimers();
    }
  });

  it("leaves lone additions, unrelated rewrites, shared punctuation and file headers unmarked", () => {
    const code = [
      "--- a/notes.md",
      "+++ b/notes.md",
      "+ a brand new line",
      " context",
      "-completely different",
      "+nothing shared here",
      "-foo();",
      "+bar();",
    ].join("\n");

    expect(changedWords(code)).toEqual([]);
  });
});

describe("applyDiffWordHighlights", () => {
  it("wraps changed words inside the existing token spans", () => {
    const code = ["-use high effort.", "+use xhigh effort."].join("\n");

    const html = toHtml(applyDiffWordHighlights(highlightedRoot(code), code));

    expect(html).toContain('<span class="chat-diff-word chat-diff-word-deletion">high</span>');
    expect(html).toContain('<span class="chat-diff-word chat-diff-word-addition">xhigh</span>');
  });

  it("keeps unchanged lines and leaves the input tree untouched", () => {
    const code = [" same", "-use high effort.", "+use xhigh effort."].join("\n");
    const root = highlightedRoot(code);
    const before = toHtml(root);
    const codeElement = (root.children[0] as Element).children[0] as Element;

    const result = applyDiffWordHighlights(root, code);
    const resultCode = (result.children[0] as Element).children[0] as Element;

    expect(toHtml(root)).toBe(before);
    expect(resultCode.children[0]).toBe(codeElement.children[0]);
  });

  it("returns the same tree when nothing changed word by word", () => {
    const code = ["+ only additions"].join("\n");
    const root = highlightedRoot(code);

    expect(applyDiffWordHighlights(root, code)).toBe(root);
  });
});
