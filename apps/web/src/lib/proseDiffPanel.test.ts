import { describe, expect, it } from "vite-plus/test";

import { getRenderablePatch } from "./diffRendering";
import { fileDiffToUnifiedPatch, proseInlineDiffForFile } from "./proseDiffPanel";

function parse(patch: string) {
  const parsed = getRenderablePatch(patch, "test");
  if (parsed?.kind !== "files") throw new Error("patch did not parse");
  return parsed.files;
}

const markdownPatch = [
  "diff --git a/docs/notes.md b/docs/notes.md",
  "--- a/docs/notes.md",
  "+++ b/docs/notes.md",
  "@@ -1,4 +1,4 @@",
  " # Notes",
  "-Use high effort for every pass.",
  "+Use xhigh effort for every pass.",
  " ",
  " The end.",
  "@@ -20,2 +20,3 @@",
  " Context here.",
  "-Old closing line with words.",
  "+New closing line with words.",
  "+An extra line.",
].join("\n");

describe("fileDiffToUnifiedPatch", () => {
  it("writes the hunks back out line for line", () => {
    const [file] = parse(markdownPatch);
    expect(fileDiffToUnifiedPatch(file!)).toBe(markdownPatch.split("\n").slice(1).join("\n"));
  });
});

describe("proseInlineDiffForFile", () => {
  it("merges each edited line of a Markdown file", () => {
    const [file] = parse(markdownPatch);
    const lines = proseInlineDiffForFile(file!);
    expect(lines?.filter((line) => line.kind === "merged")).toHaveLength(2);
    expect(lines?.[0]).toMatchObject({ kind: "meta", text: "@@ -1,4 +1,4 @@" });
    expect(lines?.at(-1)).toMatchObject({ kind: "addition", text: "+An extra line." });
  });

  it("leaves code files to the standard view", () => {
    const [file] = parse(
      [
        "diff --git a/src/a.ts b/src/a.ts",
        "--- a/src/a.ts",
        "+++ b/src/a.ts",
        "@@ -1 +1 @@",
        "-const a = 1;",
        "+const a = 2;",
      ].join("\n"),
    );
    expect(proseInlineDiffForFile(file!)).toBeNull();
  });
});
