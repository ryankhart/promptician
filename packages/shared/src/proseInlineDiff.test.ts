import { describe, expect, it } from "vite-plus/test";

import { buildProseInlineDiff, isProseFilePath, type InlineDiffLine } from "./proseInlineDiff.ts";

/** Renders merged lines as `±same[-gone-]{+new+}` for compact assertions. */
function show(lines: ReadonlyArray<InlineDiffLine> | null): string[] | null {
  return (
    lines?.map((line) =>
      line.kind === "merged"
        ? line.marker +
          line.segments
            .map((segment) =>
              segment.kind === "deletion"
                ? `[-${segment.text}-]`
                : segment.kind === "addition"
                  ? `{+${segment.text}+}`
                  : segment.text,
            )
            .join("")
        : `${line.kind}:${line.text}`,
    ) ?? null
  );
}

describe("isProseFilePath", () => {
  it("knows prose files by extension", () => {
    expect(isProseFilePath("instructions.md")).toBe(true);
    expect(isProseFilePath("docs/Notes.TXT")).toBe(true);
    expect(isProseFilePath("C:\\Users\\me\\readme.markdown")).toBe(true);
    expect(isProseFilePath("src/index.ts")).toBe(false);
    expect(isProseFilePath("Makefile")).toBe(false);
    expect(isProseFilePath(".md")).toBe(false);
  });
});

describe("buildProseInlineDiff", () => {
  it("puts a reworded Markdown line on one line, removed words before added ones", () => {
    const code = [
      "--- a/instructions.md",
      "+++ b/instructions.md",
      "@@ -1,3 +1,3 @@",
      " # Title",
      "-- Work silently: no text between tool calls.",
      "+- Work quietly: no text between any tool calls.",
    ].join("\n");

    expect(show(buildProseInlineDiff(code))).toEqual([
      "meta:--- a/instructions.md",
      "meta:+++ b/instructions.md",
      "meta:@@ -1,3 +1,3 @@",
      "context: # Title",
      "±- Work [-silently-]{+quietly+}: no text between {+any +}tool calls.",
    ]);
  });

  it("joins a reworded phrase into one swap instead of word-by-word pieces", () => {
    const code = [
      "--- a/a.md",
      "+++ b/a.md",
      "-keep the one big red fox here",
      "+keep a small blue cat here",
    ].join("\n");

    expect(show(buildProseInlineDiff(code))?.at(-1)).toBe(
      "±keep [-the one big red fox-]{+a small blue cat+} here",
    );
  });

  it("folds a short unchanged word between two changes into one swap", () => {
    const code = [
      "--- a/a.md",
      "+++ b/a.md",
      "-Work silently (no narration, plans or interim findings) between tool calls today.",
      "+Work silently (no narration or plans) between tool calls today.",
    ].join("\n");

    expect(show(buildProseInlineDiff(code))?.at(-1)).toBe(
      "±Work silently (no narration[-, plans or interim findings-]{+ or plans+}) between tool calls today.",
    );
  });

  it("keeps two far-apart edits in a long line as separate swaps", () => {
    const code = [
      "--- a/a.md",
      "+++ b/a.md",
      "-Use high effort for the first pass, then review every changed file and report the result in one short line.",
      "+Use xhigh effort for the first pass, then review every changed file and report the outcome in one short line.",
    ].join("\n");

    expect(show(buildProseInlineDiff(code))?.at(-1)).toBe(
      "±Use [-high-]{+xhigh+} effort for the first pass, then review every changed file and report the [-result-]{+outcome+} in one short line.",
    );
  });

  it("shows a mostly rewritten line as one swap between its unchanged ends", () => {
    const code = [
      "--- a/a.md",
      "+++ b/a.md",
      "-- Names: offer a few options with a pick and say why.",
      "+- Names: group options by style, mark your pick, and explain.",
    ].join("\n");

    expect(show(buildProseInlineDiff(code))?.at(-1)).toBe(
      "±- Names: [-offer a few options with a pick and say why-]{+group options by style, mark your pick, and explain+}.",
    );
  });

  it("leaves code files as separate lines", () => {
    const code = ["--- a/src/a.ts", "+++ b/src/a.ts", "-const a = 1;", "+const a = 2;"].join("\n");

    expect(buildProseInlineDiff(code)).toBeNull();
  });

  it("leaves a fence without file headers alone", () => {
    expect(buildProseInlineDiff(["-use low effort", "+use high effort"].join("\n"))).toBeNull();
  });

  it("decides per file in a multi-file diff", () => {
    const code = [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "-const a = 1;",
      "+const a = 2;",
      "diff --git a/README.md b/README.md",
      "--- a/README.md",
      "+++ b/README.md",
      "-Run it once.",
      "+Run it twice.",
    ].join("\n");

    expect(show(buildProseInlineDiff(code))).toEqual([
      "meta:diff --git a/src/a.ts b/src/a.ts",
      "meta:--- a/src/a.ts",
      "meta:+++ b/src/a.ts",
      "deletion:-const a = 1;",
      "addition:+const a = 2;",
      "meta:diff --git a/README.md b/README.md",
      "meta:--- a/README.md",
      "meta:+++ b/README.md",
      "±Run it [-once-]{+twice+}.",
    ]);
  });

  it("keeps lines with nothing in common, and extra lines, as plain lines in place", () => {
    const code = [
      "--- a/a.md",
      "+++ b/a.md",
      "-alpha one",
      "-totally different",
      "+alpha two",
      "+nothing shared at all",
      "+brand new line",
    ].join("\n");

    expect(show(buildProseInlineDiff(code))).toEqual([
      "meta:--- a/a.md",
      "meta:+++ b/a.md",
      "±alpha [-one-]{+two+}",
      "deletion:-totally different",
      "addition:+nothing shared at all",
      "addition:+brand new line",
    ]);
  });

  it("treats a new Markdown file as all added lines and merges nothing", () => {
    const code = ["--- /dev/null", "+++ b/new.md", "+# New", "+Body"].join("\n");

    expect(buildProseInlineDiff(code)).toBeNull();
  });
});

describe("buildProseInlineDiff text", () => {
  it("still spells out both the old and the new line in full", () => {
    const pairs = [
      [
        "Work silently (no narration, plans or interim findings) here.",
        "Work silently (no narration or plans) here.",
      ],
      [
        "- Names: offer a few options with a pick and say why.",
        "- Names: group options by style, mark your pick, and explain.",
      ],
      ["alpha beta gamma delta epsilon", "alpha gamma epsilon zeta"],
      ["one two three four", "one 2 three 4 five"],
    ];
    for (const [before, after] of pairs) {
      const merged = buildProseInlineDiff(
        ["--- a/a.md", "+++ b/a.md", `-${before}`, `+${after}`].join("\n"),
      )!.at(-1)!;
      expect(merged.kind).toBe("merged");
      if (merged.kind !== "merged") continue;
      const read = (skip: string) =>
        merged.segments
          .filter((segment) => segment.kind !== skip)
          .map((segment) => segment.text)
          .join("");
      expect(read("addition")).toBe(before);
      expect(read("deletion")).toBe(after);
    }
  });
});
