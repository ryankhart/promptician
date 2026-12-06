import { expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";

import { DraftId } from "~/composerDraftStore";
import { buildFileDiffEntries, getRenderablePatch } from "~/lib/diffRendering";

import "../../index.css";
import { AnnotatableCodeView } from "./AnnotatableCodeView";

const patch = [
  "diff --git a/docs/notes.md b/docs/notes.md",
  "--- a/docs/notes.md",
  "+++ b/docs/notes.md",
  "@@ -1,3 +1,3 @@",
  " # Notes",
  "-- Work silently: no text between tool calls (no narration, plans or interim findings).",
  "+- Work quietly: no text between any tool calls (no narration or plans).",
  " The end.",
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1 +1 @@",
  "-const a = 1;",
  "+const a = 2;",
  "",
].join("\n");

it("shows a Markdown file's edits on one line in the diff panel, with a switch back", async () => {
  const parsed = getRenderablePatch(patch, "prose-panel");
  if (parsed?.kind !== "files") throw new Error("Expected file diffs");
  const files = buildFileDiffEntries(parsed.files).map((entry) => ({
    ...entry,
    filePath: entry.fileDiff.name,
    collapsed: false,
  }));
  await using screen = await render(
    <div style={{ width: 720, height: 500 }}>
      <AnnotatableCodeView
        codeViewKey="prose"
        className="h-full overflow-auto"
        files={files}
        pendingFiles={[]}
        sectionId="unstaged"
        sectionTitle="Uncommitted"
        composerDraftTarget={DraftId.make("prose-panel-test")}
        options={{ theme: "pierre-dark", diffStyle: "unified", overflow: "wrap" }}
        renderHeaderFilenameSuffix={() => null}
        renderHeaderPrefix={() => null}
        onFileCollapsedChange={() => {}}
      />
    </div>,
    { router: false },
  );
  const merged = () => screen.container.querySelector(".chat-prose-diff-merged");
  await vi.waitFor(() => expect(merged()).not.toBeNull(), { timeout: 10_000 });
  expect(merged()!.textContent).toContain("silentlyquietly");
  // The header still counts the file's real edits, not the rows the one-line view leaves out.
  const shownCounts = () =>
    [...document.querySelectorAll("diffs-container")].map((host) =>
      [
        ...(host.shadowRoot?.querySelectorAll("[data-deletions-count], [data-additions-count]") ??
          []),
      ]
        .filter((count) => getComputedStyle(count).display !== "none")
        .map((count) => count.textContent),
    );
  await vi.waitFor(() => expect(shownCounts()).toEqual([[], ["-1", "+1"]]));
  expect(
    screen.container.querySelector('[aria-label="1 additions, 1 deletions"]')?.textContent,
  ).toBe("-1+1");
  // Only the Markdown file gets the switch.
  const toggles = () => [
    ...document.querySelectorAll<HTMLButtonElement>("[data-prose-diff-toggle]"),
  ];
  await vi.waitFor(() => expect(toggles()).toHaveLength(1));
  await act(async () => toggles()[0]!.click());
  await vi.waitFor(() => expect(merged()).toBeNull());
  // The usual rows come back, not the empty body the one-line view left behind.
  await vi.waitFor(() =>
    expect(
      [...document.querySelectorAll("diffs-container")].some((host) =>
        host.shadowRoot?.textContent?.includes("Work silently"),
      ),
    ).toBe(true),
  );
  await vi.waitFor(() =>
    expect(shownCounts()).toEqual([
      ["-1", "+1"],
      ["-1", "+1"],
    ]),
  );
  await act(async () => toggles()[0]!.click());
  await vi.waitFor(() => expect(merged()).not.toBeNull());
});
