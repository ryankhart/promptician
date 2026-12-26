import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";

import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";

import {
  buildThreadWorkspaceChoicePrompt,
  sanitizeThreadWorkspaceChoiceReason,
  THREAD_WORKSPACE_CHOICE_MAX_THREADS,
} from "./threadWorkspaceChoice.ts";

const base = {
  cwd: "/repo",
  projectTitle: "Promptician",
  message: "Add a settings toggle",
  fallback: "project_folder" as const,
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4-mini" },
};

describe("buildThreadWorkspaceChoicePrompt", () => {
  it("describes each unsettled thread and the person's default", () => {
    const { prompt } = buildThreadWorkspaceChoicePrompt({
      ...base,
      otherThreads: [
        {
          title: "Refactor the parser",
          branch: "main",
          inWorktree: false,
          working: true,
          minutesSinceActivity: 0,
          latestMessage: "Rename   the\nparser module",
        },
        {
          title: "Fix login",
          branch: "t3/fix-login",
          inWorktree: true,
          working: false,
          minutesSinceActivity: 42,
          latestMessage: null,
        },
      ],
    });
    expect(prompt).toContain('- "Refactor the parser": in the project folder; working now');
    expect(prompt).toContain('latest message: "Rename the parser module"');
    expect(prompt).toContain(
      '- "Fix login": in its own worktree (branch t3/fix-login); idle, last active 42 min ago',
    );
    expect(prompt).toContain('When unsure, pick "project_folder"');
    expect(prompt).toContain("<<<MESSAGE\nAdd a settings toggle\nMESSAGE>>>");
  });

  it("says when no other thread is unsettled and caps a long list", () => {
    expect(buildThreadWorkspaceChoicePrompt({ ...base, otherThreads: [] }).prompt).toContain(
      "newest first:\n(none)",
    );
    const many = Array.from({ length: THREAD_WORKSPACE_CHOICE_MAX_THREADS + 5 }, (_, index) => ({
      title: `Thread ${index}`,
      branch: null,
      inWorktree: false,
      working: false,
      minutesSinceActivity: index,
      latestMessage: null,
    }));
    const { prompt } = buildThreadWorkspaceChoicePrompt({ ...base, otherThreads: many });
    expect(prompt).toContain(`"Thread ${THREAD_WORKSPACE_CHOICE_MAX_THREADS - 1}"`);
    expect(prompt).not.toContain(`"Thread ${THREAD_WORKSPACE_CHOICE_MAX_THREADS}"`);
  });

  it("accepts only the two workspaces", () => {
    const { outputSchema } = buildThreadWorkspaceChoicePrompt({ ...base, otherThreads: [] });
    const decode = Schema.decodeUnknownSync(outputSchema);
    expect(decode({ workspace: "worktree", reason: "Own branch." })).toEqual({
      workspace: "worktree",
      reason: "Own branch.",
    });
    expect(() => decode({ workspace: "local", reason: "" })).toThrow();
  });
});

describe("sanitizeThreadWorkspaceChoiceReason", () => {
  it("keeps one short line", () => {
    expect(sanitizeThreadWorkspaceChoiceReason("  Own\nbranch. ")).toBe("Own branch.");
    expect(sanitizeThreadWorkspaceChoiceReason("x".repeat(300))).toHaveLength(200);
  });
});
