import { diffWordsWithSpace } from "diff";
import type { Element, ElementContent, Root, RootContent, Text } from "hast";

/** Character ranges, within one line of a ```diff fence, whose words changed. */
export interface DiffWordRange {
  readonly start: number;
  readonly end: number;
}

export type DiffWordKind = "deletion" | "addition";

export interface DiffLineWordHighlights {
  readonly kind: DiffWordKind;
  readonly ranges: ReadonlyArray<DiffWordRange>;
}

// Word diffs cost O(n·d); past this a line is left with its plain line colors.
const MAX_COMPARED_LINE_LENGTH = 10_000;
const COMPARISON_TIMEOUT_MS = 25;
// Shared by every pair in one fence; pairs left once it runs out stay plain.
const FENCE_BUDGET_MS = 50;

function isFileHeaderPair(lines: ReadonlyArray<string>, index: number): boolean {
  return lines[index]?.startsWith("--- ") === true && lines[index + 1]?.startsWith("+++ ") === true;
}

/** The range of `value` placed at `offset`, without its outer whitespace; null if blank. */
function wordRange(value: string, offset: number): DiffWordRange | null {
  const start = value.search(/\S/);
  if (start === -1) return null;
  return { start: offset + start, end: offset + value.trimEnd().length };
}

function mergeRangesAcrossSpaces(
  ranges: ReadonlyArray<DiffWordRange>,
  text: string,
): DiffWordRange[] {
  const merged: DiffWordRange[] = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && /^\s*$/.test(text.slice(previous.end, range.start))) {
      merged[merged.length - 1] = { start: previous.start, end: range.end };
    } else {
      merged.push(range);
    }
  }
  return merged;
}

/**
 * Compares one removed line with the added line that replaced it and returns
 * the changed words on each side, offset past the leading `-`/`+` marker.
 * Returns null when the lines share no words, since then the whole line is
 * the change and its line color already says so.
 */
function compareLinePair(
  removedLine: string,
  addedLine: string,
  timeoutMs: number,
): { removed: DiffWordRange[]; added: DiffWordRange[] } | null {
  const before = removedLine.slice(1);
  const after = addedLine.slice(1);
  if (before.length > MAX_COMPARED_LINE_LENGTH || after.length > MAX_COMPARED_LINE_LENGTH) {
    return null;
  }
  const removed: DiffWordRange[] = [];
  const added: DiffWordRange[] = [];
  let beforeOffset = 1;
  let afterOffset = 1;
  let sharesWords = false;
  // Highlighting runs while the chat renders, so a slow comparison gives up
  // and leaves the line with its plain color.
  const parts = diffWordsWithSpace(before, after, { timeout: timeoutMs });
  if (!parts) return null;
  for (const part of parts) {
    const length = part.value.length;
    if (part.removed) {
      const range = wordRange(part.value, beforeOffset);
      if (range) removed.push(range);
      beforeOffset += length;
    } else if (part.added) {
      const range = wordRange(part.value, afterOffset);
      if (range) added.push(range);
      afterOffset += length;
    } else {
      // Shared punctuation alone (`();`, `.`) doesn't make two lines versions of each other.
      if (/[\p{L}\p{N}]/u.test(part.value)) sharesWords = true;
      beforeOffset += length;
      afterOffset += length;
    }
  }
  if (!sharesWords || (removed.length === 0 && added.length === 0)) return null;
  return {
    removed: mergeRangesAcrossSpaces(removed, removedLine),
    added: mergeRangesAcrossSpaces(added, addedLine),
  };
}

/**
 * Finds the changed words in a unified diff. Each run of `-` lines followed by
 * a run of `+` lines is paired line by line, in order, like GitHub does.
 */
export function computeDiffWordHighlights(code: string): Map<number, DiffLineWordHighlights> {
  const lines = code.split("\n");
  const highlights = new Map<number, DiffLineWordHighlights>();
  const deadline = Date.now() + FENCE_BUDGET_MS;
  let index = 0;
  while (index < lines.length) {
    if (isFileHeaderPair(lines, index)) {
      index += 2;
      continue;
    }
    if (!lines[index]?.startsWith("-")) {
      index += 1;
      continue;
    }
    const removedIndexes: number[] = [];
    const addedIndexes: number[] = [];
    for (; index < lines.length; index += 1) {
      const line = lines[index]!;
      // `\ No newline at end of file` sits between a removed line and its replacement.
      if (line.startsWith("\\")) continue;
      if (line.startsWith("-") && addedIndexes.length === 0 && !isFileHeaderPair(lines, index)) {
        removedIndexes.push(index);
      } else if (line.startsWith("+")) {
        addedIndexes.push(index);
      } else break;
    }
    const pairCount = Math.min(removedIndexes.length, addedIndexes.length);
    for (let pair = 0; pair < pairCount; pair += 1) {
      const removedIndex = removedIndexes[pair]!;
      const addedIndex = addedIndexes[pair]!;
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) return highlights;
      const result = compareLinePair(
        lines[removedIndex]!,
        lines[addedIndex]!,
        Math.min(COMPARISON_TIMEOUT_MS, remainingMs),
      );
      if (!result) continue;
      if (result.removed.length > 0) {
        highlights.set(removedIndex, { kind: "deletion", ranges: result.removed });
      }
      if (result.added.length > 0) {
        highlights.set(addedIndex, { kind: "addition", ranges: result.added });
      }
    }
  }
  return highlights;
}

function textOf(node: ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map(textOf).join("");
  return "";
}

function markRanges(
  nodes: ReadonlyArray<ElementContent>,
  highlight: DiffLineWordHighlights,
  offset: { value: number },
): ElementContent[] {
  const className = `chat-diff-word chat-diff-word-${highlight.kind}`;
  return nodes.flatMap((node): ElementContent[] => {
    if (node.type === "element") {
      return [{ ...node, children: markRanges(node.children, highlight, offset) }];
    }
    if (node.type !== "text") return [node];
    const start = offset.value;
    const end = start + node.value.length;
    offset.value = end;
    const pieces: ElementContent[] = [];
    let cursor = start;
    for (const range of highlight.ranges) {
      const from = Math.max(range.start, cursor);
      const to = Math.min(range.end, end);
      if (from >= to) continue;
      if (from > cursor)
        pieces.push({ type: "text", value: node.value.slice(cursor - start, from - start) });
      const marked: Text = { type: "text", value: node.value.slice(from - start, to - start) };
      pieces.push({
        type: "element",
        tagName: "span",
        properties: { className: [className] },
        children: [marked],
      });
      cursor = to;
    }
    if (cursor === start) return [node];
    if (cursor < end) pieces.push({ type: "text", value: node.value.slice(cursor - start) });
    return pieces;
  });
}

type HighlightedRoot = Root | { type: "root"; children: ReadonlyArray<RootContent> };

/**
 * Wraps the changed words of paired `-`/`+` lines in highlighted spans. Lines
 * are matched to the source by their text, so a renderer that splits lines
 * differently is left untouched. Unchanged lines keep their node identity.
 */
export function applyDiffWordHighlights<T extends HighlightedRoot>(root: T, code: string): T {
  const highlights = computeDiffWordHighlights(code);
  if (highlights.size === 0) return root;
  const pre = root.children[0];
  if (pre?.type !== "element" || pre.tagName !== "pre") return root;
  const codeElement = pre.children[0];
  if (codeElement?.type !== "element" || codeElement.tagName !== "code") return root;
  const sourceLines = code.split("\n");
  let lineIndex = 0;
  let changed = false;
  const children = codeElement.children.map((node) => {
    if (node.type !== "element") return node;
    const index = lineIndex;
    lineIndex += 1;
    const highlight = highlights.get(index);
    if (!highlight || textOf(node) !== sourceLines[index]) return node;
    changed = true;
    return {
      ...node,
      children: markRanges(node.children, highlight, { value: 0 }),
    } satisfies Element;
  });
  if (!changed) return root;
  const nextCode: Element = { ...codeElement, children };
  const nextPre: Element = { ...pre, children: [nextCode, ...pre.children.slice(1)] };
  return { ...root, children: [nextPre, ...root.children.slice(1)] } as T;
}
