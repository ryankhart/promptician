import { describe, expect, it } from "vite-plus/test";

import type { HighlightedLines } from "../lib/highlights";
import { markDiffFenceWords } from "./diffFenceWordHighlights";

/** Tokens the way a diff grammar splits them: the marker, then the rest of the line. */
function diffTokens(code: string): HighlightedLines {
  return code.split("\n").map((line) => [
    { content: line.slice(0, 1), color: "#marker", fontStyle: null },
    { content: line.slice(1), color: line.startsWith("-") ? "#red" : "#green", fontStyle: null },
  ]);
}

function changedWords(code: string, lines: HighlightedLines = diffTokens(code)) {
  return markDiffFenceWords(code, lines).flatMap((line, index) =>
    line
      .filter((token) => token.diffWord)
      .map((token) => ({ line: index, kind: token.diffWord, word: token.content })),
  );
}

describe("markDiffFenceWords", () => {
  it("splits out the changed words of a paired line and keeps their token color", () => {
    const code = ["-use high effort.", "+use xhigh effort."].join("\n");

    const [removed, added] = markDiffFenceWords(code, diffTokens(code));

    expect(removed).toEqual([
      { content: "-", color: "#marker", fontStyle: null },
      { content: "use ", color: "#red", fontStyle: null },
      { content: "high", color: "#red", fontStyle: null, diffWord: "deletion" },
      { content: " effort.", color: "#red", fontStyle: null },
    ]);
    expect(added?.find((token) => token.diffWord)).toEqual({
      content: "xhigh",
      color: "#green",
      fontStyle: null,
      diffWord: "addition",
    });
  });

  it("marks a changed phrase that spans several tokens", () => {
    const code = [
      "- One report, short enough to scan: outcome first.",
      "+ One report, short enough to scan in about 10 seconds: outcome first.",
    ].join("\n");
    const lines: HighlightedLines = code
      .split("\n")
      .map((line) =>
        line.split(/(?<= )/).map((content) => ({ content, color: null, fontStyle: null })),
      );

    expect(changedWords(code, lines)).toEqual([
      { line: 1, kind: "addition", word: "in about 10 seconds" },
    ]);
  });

  it("matches lines of a CRLF fence", () => {
    const code = ["-use high effort.", "+use xhigh effort."].join("\r\n");
    const lines = diffTokens(code.replaceAll("\r", ""));

    expect(changedWords(code, lines)).toEqual([
      { line: 0, kind: "deletion", word: "high" },
      { line: 1, kind: "addition", word: "xhigh" },
    ]);
  });

  it("returns the same lines when nothing changed word by word", () => {
    const code = ["+ only additions", " context"].join("\n");
    const lines = diffTokens(code);

    expect(markDiffFenceWords(code, lines)).toBe(lines);
  });

  it("leaves a line whose tokens don't spell its source line", () => {
    const code = ["-use high effort.", "+use xhigh effort."].join("\n");
    const lines = diffTokens("-something else\n+use xhigh effort.");

    expect(changedWords(code, lines)).toEqual([{ line: 1, kind: "addition", word: "xhigh" }]);
  });
});
