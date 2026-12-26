import { assert, describe, it } from "@effect/vitest";
import type { PromptCompletionInput } from "@t3tools/provider-core/server/promptCompletion";
import { ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { completeForThread } from "./PromptCompletion.ts";

class ThreadMissing extends Schema.TaggedError<ThreadMissing>()("ThreadMissing", {}) {}

const threadId = ThreadId.make("thread-1");
const runId = RunId.make("run-1");
const projectId = ProjectId.make("project-1");
const modelSelection = DEFAULT_SERVER_SETTINGS.textGenerationModelSelection;

function harness(options: { enabled?: boolean; threadMissing?: boolean } = {}) {
  const calls: Array<PromptCompletionInput> = [];
  const services = {
    completion: {
      complete: (input: PromptCompletionInput) => {
        calls.push(input);
        return Effect.succeed({ completion: " login bug" });
      },
    },
    threads: {
      getThreadRecords: () =>
        options.threadMissing
          ? Effect.fail(new ThreadMissing())
          : Effect.succeed({
              thread: { projectId, worktreePath: "/worktree" },
              messages: [
                { role: "user", text: "Look at the auth module.", streaming: false },
                { role: "user", text: "Why does login fail?", streaming: false },
                { role: "assistant", text: "The cookie expires early.", streaming: false },
                { role: "assistant", text: "Still typing", streaming: true },
              ],
            }),
    },
    projects: {
      get: () => Effect.succeedSome({ workspaceRoot: "/project" }),
    },
    serverSettings: {
      getSettings: Effect.succeed({
        ...DEFAULT_SERVER_SETTINGS,
        promptCompletionEnabled: options.enabled ?? true,
        textGenerationModelSelection: modelSelection,
      }),
    },
  } as never;
  return { calls, services };
}

describe("completeForThread", () => {
  it.effect("asks the model with the latest run's settled messages, steers included", () =>
    Effect.gen(function* () {
      const { calls, services } = harness();
      const result = yield* completeForThread(
        { draft: "Please fix the", threadId, runId },
        services,
      );
      assert.strictEqual(result.completion, " login bug");
      assert.strictEqual(calls.length, 1);
      assert.strictEqual(calls[0]?.draft, "Please fix the");
      assert.strictEqual(calls[0]?.cwd, "/worktree");
      assert.strictEqual(calls[0]?.userMessage, "Why does login fail?");
      assert.strictEqual(calls[0]?.assistantReply, "The cookie expires early.");
    }),
  );

  it.effect(
    "answers empty without a model call when the Labs switch is off or the draft blank",
    () =>
      Effect.gen(function* () {
        const off = harness({ enabled: false });
        const offResult = yield* completeForThread({ draft: "Please fix the" }, off.services);
        assert.strictEqual(offResult.completion, "");
        assert.strictEqual(off.calls.length, 0);

        const blank = harness();
        const blankResult = yield* completeForThread({ draft: "   " }, blank.services);
        assert.strictEqual(blankResult.completion, "");
        assert.strictEqual(blank.calls.length, 0);
      }),
  );

  it.effect("still completes a thread it cannot read, without its context", () =>
    Effect.gen(function* () {
      const { calls, services } = harness({ threadMissing: true });
      const result = yield* completeForThread(
        { draft: "Please fix the", threadId, runId, projectId },
        services,
      );
      assert.strictEqual(result.completion, " login bug");
      assert.strictEqual(calls[0]?.userMessage, undefined);
      assert.strictEqual(calls[0]?.cwd, "/project");
      assert.strictEqual(calls[0]?.projectId, projectId);
    }),
  );
});
