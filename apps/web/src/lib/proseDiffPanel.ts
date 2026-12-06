import type { FileDiffMetadata } from "@pierre/diffs";
import {
  buildProseInlineDiff,
  isProseFilePath,
  type InlineDiffLine,
} from "@t3tools/shared/proseInlineDiff";

import { resolveFileDiffPath, resolveFileDiffPreviousPath } from "./diffRendering";

function lineText(line: string | undefined): string {
  return (line ?? "").replace(/\r?\n$/, "");
}

/** Writes a parsed file diff back out as a unified patch with its file headers. */
export function fileDiffToUnifiedPatch(fileDiff: FileDiffMetadata): string {
  const out = [
    `--- a/${resolveFileDiffPreviousPath(fileDiff)}`,
    `+++ b/${resolveFileDiffPath(fileDiff)}`,
  ];
  for (const hunk of fileDiff.hunks) {
    out.push(
      `@@ -${hunk.deletionStart},${hunk.deletionCount} +${hunk.additionStart},${hunk.additionCount} @@${
        hunk.hunkContext ? ` ${hunk.hunkContext}` : ""
      }`,
    );
    for (const content of hunk.hunkContent) {
      if (content.type === "context") {
        for (let index = 0; index < content.lines; index += 1) {
          out.push(` ${lineText(fileDiff.additionLines[content.additionLineIndex + index])}`);
        }
        continue;
      }
      for (let index = 0; index < content.deletions; index += 1) {
        out.push(`-${lineText(fileDiff.deletionLines[content.deletionLineIndex + index])}`);
      }
      for (let index = 0; index < content.additions; index += 1) {
        out.push(`+${lineText(fileDiff.additionLines[content.additionLineIndex + index])}`);
      }
    }
  }
  return out.join("\n");
}

const inlineCache = new WeakMap<FileDiffMetadata, ReadonlyArray<InlineDiffLine> | null>();

/**
 * The one-line-per-edit view of a Markdown or text file's diff, without the
 * file headers (the panel shows its own), or null when the file isn't prose
 * or no edited line could be merged.
 */
export function proseInlineDiffForFile(
  fileDiff: FileDiffMetadata,
): ReadonlyArray<InlineDiffLine> | null {
  if (!isProseFilePath(resolveFileDiffPath(fileDiff)) || fileDiff.hunks.length === 0) return null;
  const cached = inlineCache.get(fileDiff);
  if (cached !== undefined) return cached;
  const lines = buildProseInlineDiff(fileDiffToUnifiedPatch(fileDiff));
  const body = lines ? lines.slice(2) : null;
  inlineCache.set(fileDiff, body);
  return body;
}
