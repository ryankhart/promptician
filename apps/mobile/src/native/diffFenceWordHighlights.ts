import { createContext } from "react";

import { computeDiffWordHighlights, type DiffWordKind } from "@t3tools/shared/diffWordHighlights";

import { applyDiffRangesToTokens } from "../features/review/reviewWordDiffs";
import type { HighlightedLines, HighlightedToken } from "../lib/highlights";

export interface DiffFenceToken extends HighlightedToken {
  /** Set on the words that changed between a removed line and the added line that replaced it. */
  readonly diffWord?: DiffWordKind;
}

/**
 * Splits the tokens of a ```diff fence so the changed words of each paired
 * `-`/`+` line become their own tokens, as on desktop. A line whose tokens
 * don't spell its source line is left as it is.
 */
export function markDiffFenceWords(
  code: string,
  lines: HighlightedLines,
): ReadonlyArray<ReadonlyArray<DiffFenceToken>> {
  const highlights = computeDiffWordHighlights(code);
  if (highlights.size === 0) return lines;
  const sourceLines = code.split("\n");
  return lines.map((line, index) => {
    const highlight = highlights.get(index);
    if (!highlight) return line;
    const text = line.map((token) => token.content).join("");
    if (text !== sourceLines[index]?.replace(/\r$/, "")) return line;
    return applyDiffRangesToTokens(line, highlight.ranges).map(
      ({ diffHighlight, ...token }): DiffFenceToken =>
        diffHighlight ? { ...token, diffWord: highlight.kind } : token,
    );
  });
}

/**
 * True while the reply around a code block is still streaming in. Changed
 * words are marked once it finishes, so a diff line still being written
 * doesn't flash highlights that move as it grows.
 */
export const MarkdownReplyStreamingContext = createContext(false);
