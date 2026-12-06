import { diffWordsWithSpace } from "diff";

/**
 * Inline view of a ```diff fence whose files are prose (Markdown, plain text).
 * A removed line and the added line that replaced it become one line, with the
 * removed words struck through in red right next to the added words in green,
 * so a long rewrapped paragraph isn't printed twice.
 */

export type InlineDiffSegmentKind = "same" | "deletion" | "addition";

interface RawSegment {
  readonly kind: InlineDiffSegmentKind;
  readonly text: string;
}

export interface InlineDiffSegment extends RawSegment {
  /** Stable within its line, for list keys. */
  readonly key: number;
}

type RawLine =
  | { readonly kind: "context" | "deletion" | "addition" | "meta"; readonly text: string }
  | {
      readonly kind: "merged";
      /** The line's marker column, then its segments. */
      readonly marker: string;
      readonly segments: ReadonlyArray<RawSegment>;
    };

export type InlineDiffLine = (
  | Exclude<RawLine, { kind: "merged" }>
  | {
      readonly kind: "merged";
      readonly marker: string;
      readonly segments: ReadonlyArray<InlineDiffSegment>;
    }
) & {
  /** Stable within the fence, for list keys. */
  readonly key: number;
};

const PROSE_EXTENSIONS = new Set([
  "md",
  "markdown",
  "mdx",
  "mdown",
  "txt",
  "text",
  "rst",
  "adoc",
  "asciidoc",
  "org",
]);

// Word diffs cost O(n·d); past this a pair stays as two plain lines.
const MAX_COMPARED_LINE_LENGTH = 10_000;
const COMPARISON_TIMEOUT_MS = 25;
// Shared by every pair in one fence; pairs left once it runs out stay as two lines.
const FENCE_BUDGET_MS = 50;

/** True for a file path whose diffs read as sentences rather than code. */
export function isProseFilePath(path: string): boolean {
  const name = path.trim().split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return false;
  return PROSE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

function headerPath(line: string): string | null {
  const path = line
    .slice(4)
    .replace(/\t.*$/, "")
    .trim()
    .replace(/^"(.*)"$/, "$1");
  if (path === "/dev/null" || path.length === 0) return null;
  return path.replace(/^[ab]\//, "");
}

function isFileHeaderPair(lines: ReadonlyArray<string>, index: number): boolean {
  return lines[index]?.startsWith("--- ") === true && lines[index + 1]?.startsWith("+++ ") === true;
}

// Unchanged text this short between two changes is folded into one swap, so
// "[-, plans-] or [-interim findings-]{+plans+}" reads as one rewritten phrase.
const MAX_FOLDED_GAP_WORDS = 2;
const MAX_FOLDED_GAP_LENGTH = 15;
// When at least this share of a line's words changed, everything between its
// first and last change becomes one swap: a rewrite reads better whole than
// as alternating scraps.
const REWRITE_SHARE = 0.5;

type Piece =
  | { readonly kind: "same"; readonly text: string }
  | { readonly kind: "change"; readonly deletion: string; readonly addition: string };

function wordCount(text: string): number {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)?.length ?? 0;
}

/** Joins two changes and the unchanged text between them into one swap. */
function fold(left: Piece & { kind: "change" }, gap: string, right: Piece & { kind: "change" }) {
  // The gap stays on both sides, so old and new text each still read in full.
  return {
    kind: "change" as const,
    deletion: left.deletion + gap + right.deletion,
    addition: left.addition + gap + right.addition,
  };
}

function foldGaps(pieces: Piece[], shouldFold: (gap: string) => boolean): Piece[] {
  const result: Piece[] = [];
  for (const piece of pieces) {
    const gap = result.at(-1);
    const left = result.at(-2);
    if (
      piece.kind === "change" &&
      gap?.kind === "same" &&
      left?.kind === "change" &&
      shouldFold(gap.text)
    ) {
      result.splice(-2, 2, fold(left, gap.text, piece));
    } else {
      result.push(piece);
    }
  }
  return result;
}

function toSegments(pieces: ReadonlyArray<Piece>): RawSegment[] {
  const segments: RawSegment[] = [];
  for (const piece of pieces) {
    if (piece.kind === "same") {
      segments.push(piece);
      continue;
    }
    let { deletion, addition } = piece;
    // Whitespace both sides start or end with is unchanged text around the swap.
    let leading = "";
    while (
      deletion.length > leading.length &&
      addition.length > leading.length &&
      /\s/.test(deletion[leading.length]!) &&
      deletion[leading.length] === addition[leading.length]
    ) {
      leading += deletion[leading.length];
    }
    deletion = deletion.slice(leading.length);
    addition = addition.slice(leading.length);
    let trailing = "";
    while (
      deletion.length > trailing.length &&
      addition.length > trailing.length &&
      /\s/.test(deletion.at(-1 - trailing.length)!) &&
      deletion.at(-1 - trailing.length) === addition.at(-1 - trailing.length)
    ) {
      trailing = deletion.at(-1 - trailing.length)! + trailing;
    }
    deletion = deletion.slice(0, deletion.length - trailing.length);
    addition = addition.slice(0, addition.length - trailing.length);
    // A side that is only folded-in spaces was a pure removal or insertion.
    if (!deletion.trim()) [deletion, trailing] = ["", deletion + trailing];
    if (!addition.trim()) [addition, trailing] = ["", addition + trailing];
    if (leading) segments.push({ kind: "same", text: leading });
    if (deletion) segments.push({ kind: "deletion", text: deletion });
    if (addition) segments.push({ kind: "addition", text: addition });
    if (trailing) segments.push({ kind: "same", text: trailing });
  }
  return segments;
}

/**
 * Turns a word diff into the merged line's segments. Changes next to each
 * other become one swap (removed words, then added words); short unchanged
 * gaps between changes are folded in; a mostly rewritten line becomes one swap.
 */
function mergeSegments(
  parts: ReadonlyArray<{ value: string; added?: boolean; removed?: boolean }>,
): RawSegment[] | null {
  let pieces: Piece[] = [];
  for (const part of parts) {
    const last = pieces.at(-1);
    if (!part.added && !part.removed) {
      pieces.push({ kind: "same", text: part.value });
    } else if (last?.kind === "change") {
      pieces[pieces.length - 1] = {
        kind: "change",
        deletion: last.deletion + (part.removed ? part.value : ""),
        addition: last.addition + (part.added ? part.value : ""),
      };
    } else {
      pieces.push({
        kind: "change",
        deletion: part.removed ? part.value : "",
        addition: part.added ? part.value : "",
      });
    }
  }
  // Shared punctuation alone (`();`, `.`) doesn't make two lines versions of each other.
  if (!pieces.some((piece) => piece.kind === "same" && /[\p{L}\p{N}]/u.test(piece.text))) {
    return null;
  }
  if (!pieces.some((piece) => piece.kind === "change")) return null;
  const sameWords = pieces.reduce(
    (sum, piece) => sum + (piece.kind === "same" ? wordCount(piece.text) : 0),
    0,
  );
  const changedWords = pieces.reduce(
    (sum, piece) =>
      sum +
      (piece.kind === "change"
        ? Math.max(wordCount(piece.deletion), wordCount(piece.addition))
        : 0),
    0,
  );
  const rewritten = changedWords / (changedWords + sameWords) >= REWRITE_SHARE;
  pieces = foldGaps(
    pieces,
    (gap) =>
      rewritten ||
      /^\s+$/.test(gap) ||
      (wordCount(gap) <= MAX_FOLDED_GAP_WORDS && gap.length <= MAX_FOLDED_GAP_LENGTH),
  );
  return toSegments(pieces);
}

function mergePair(removedLine: string, addedLine: string, timeoutMs: number): RawLine | null {
  const before = removedLine.slice(1);
  const after = addedLine.slice(1);
  if (before.length > MAX_COMPARED_LINE_LENGTH || after.length > MAX_COMPARED_LINE_LENGTH) {
    return null;
  }
  const parts = diffWordsWithSpace(before, after, { timeout: timeoutMs });
  if (!parts) return null;
  const segments = mergeSegments(parts);
  if (!segments || !segments.some((segment) => segment.kind !== "same")) return null;
  return { kind: "merged", marker: "±", segments };
}

function plainLine(line: string): RawLine {
  if (line.startsWith("-")) return { kind: "deletion", text: line };
  if (line.startsWith("+")) return { kind: "addition", text: line };
  return { kind: "context", text: line };
}

/**
 * Builds the inline view for a ```diff fence, or returns null when no file in
 * it is prose or nothing could be merged, so the fence keeps its usual look.
 * A file is known from its `--- a/path` / `+++ b/path` headers (or a
 * `diff --git` line); lines before any header are left as they are.
 */
export function buildProseInlineDiff(code: string): InlineDiffLine[] | null {
  const lines = code.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  const result: RawLine[] = [];
  const deadline = performance.now() + FENCE_BUDGET_MS;
  let prose = false;
  let merged = false;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index]!;
    if (isFileHeaderPair(lines, index)) {
      const path = headerPath(lines[index + 1]!) ?? headerPath(line);
      prose = path !== null && isProseFilePath(path);
      result.push({ kind: "meta", text: line }, { kind: "meta", text: lines[index + 1]! });
      index += 2;
      continue;
    }
    if (line.startsWith("diff --git ")) {
      const path = / b\/(.+)$/.exec(line)?.[1];
      prose = path !== undefined && isProseFilePath(path);
      result.push({ kind: "meta", text: line });
      index += 1;
      continue;
    }
    if (line.startsWith("@@") || line.startsWith("\\")) {
      result.push({ kind: "meta", text: line });
      index += 1;
      continue;
    }
    if (!prose || !line.startsWith("-")) {
      result.push(plainLine(line));
      index += 1;
      continue;
    }
    const removed: string[] = [];
    const added: string[] = [];
    for (; index < lines.length; index += 1) {
      const current = lines[index]!;
      // `\ No newline at end of file` sits between a removed line and its replacement.
      if (current.startsWith("\\")) continue;
      if (current.startsWith("-") && added.length === 0 && !isFileHeaderPair(lines, index)) {
        removed.push(current);
      } else if (current.startsWith("+") && !isFileHeaderPair(lines, index - 1)) {
        added.push(current);
      } else break;
    }
    // Pair in order, like GitHub; each merged line takes its removed line's place.
    const pairs = removed.map((removedLine, pair) => {
      const addedLine = added[pair];
      if (addedLine === undefined) return null;
      const remainingMs = deadline - performance.now();
      if (remainingMs <= 0) return null;
      return mergePair(removedLine, addedLine, Math.min(COMPARISON_TIMEOUT_MS, remainingMs));
    });
    removed.forEach((removedLine, pair) => {
      const mergedLine = pairs[pair];
      if (mergedLine) merged = true;
      result.push(mergedLine ?? plainLine(removedLine));
    });
    added.forEach((addedLine, pair) => {
      if (!pairs[pair]) result.push(plainLine(addedLine));
    });
  }
  if (!merged) return null;
  return result.map((line, key): InlineDiffLine =>
    line.kind === "merged"
      ? {
          ...line,
          key,
          segments: line.segments.map((segment, segmentKey) => ({ ...segment, key: segmentKey })),
        }
      : { ...line, key },
  );
}
