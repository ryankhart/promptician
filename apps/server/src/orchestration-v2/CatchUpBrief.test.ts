import { assert, describe, it } from "@effect/vitest";
import type { CatchUpBriefInput } from "@t3tools/provider-core/server/catchUpBrief";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { briefForThread } from "./CatchUpBrief.ts";

const threadId = ThreadId.make("thread-1");
const projectId = ProjectId.make("project-1");
const at = (iso: string) => DateTime.makeUnsafe(iso);

function harness(options: { enabled?: boolean; withoutSummary?: boolean } = {}) {
  const calls: Array<CatchUpBriefInput> = [];
  const services = {
    briefs: {
      brief: (input: CatchUpBriefInput) => {
        calls.push(input);
        return Effect.succeed({ brief: "- The agent fixed it." });
      },
    },
    threads: {
      getThreadRecords: () =>
        Effect.succeed({
          thread: { projectId, worktreePath: "/worktree", title: "Fix login" },
          turnItems: options.withoutSummary
            ? []
            : [
                {
                  type: "compaction",
                  status: "completed",
                  summary: "Old plan",
                  updatedAt: at("2026-12-11T09:00:00Z"),
                },
                {
                  type: "compaction",
                  status: "completed",
                  summary: "Keep SSO",
                  updatedAt: at("2026-12-11T11:06:00Z"),
                },
                {
                  type: "compaction",
                  status: "failed",
                  summary: "Ignore",
                  updatedAt: at("2026-12-11T11:07:00Z"),
                },
              ],
          messages: [
            {
              role: "user",
              text: "Fix login.",
              streaming: false,
              createdAt: at("2026-12-11T10:00:00Z"),
              updatedAt: at("2026-12-11T10:00:00Z"),
            },
            {
              role: "assistant",
              text: "Looking, then a long answer.",
              streaming: false,
              createdAt: at("2026-12-11T10:01:00Z"),
              // Started before the visit and finished after it.
              updatedAt: at("2026-12-11T10:40:00Z"),
            },
            {
              role: "assistant",
              text: "Fixed it.",
              streaming: false,
              createdAt: at("2026-12-11T11:00:00Z"),
              updatedAt: at("2026-12-11T11:00:00Z"),
            },
            {
              role: "user",
              text: "Task finished.",
              notification: { source: "task", outcome: "succeeded", summary: "Tests passed" },
              streaming: false,
              createdAt: at("2026-12-11T11:05:00Z"),
              updatedAt: at("2026-12-11T11:05:00Z"),
            },
            {
              role: "assistant",
              text: "Started while away, finished after reopening.",
              streaming: false,
              createdAt: at("2026-12-11T11:08:00Z"),
              updatedAt: at("2026-12-11T11:15:00Z"),
            },
            {
              role: "user",
              text: "Sent after reopening.",
              streaming: false,
              createdAt: at("2026-12-11T11:20:00Z"),
              updatedAt: at("2026-12-11T11:20:00Z"),
            },
            {
              role: "assistant",
              text: "Still typ",
              streaming: true,
              createdAt: at("2026-12-11T11:06:00Z"),
              updatedAt: at("2026-12-11T11:06:00Z"),
            },
          ],
        }),
    },
    projects: { get: () => Effect.succeedSome({ workspaceRoot: "/project" }) },
    serverSettings: {
      getSettings: Effect.succeed({
        ...DEFAULT_SERVER_SETTINGS,
        catchUpEnabled: options.enabled ?? true,
      }),
    },
  } as never;
  return { calls, services };
}

describe("briefForThread", () => {
  it.effect(
    "uses the latest completed summary and settled messages after it regardless of the visit",
    () =>
      Effect.gen(function* () {
        const { calls, services } = harness();
        yield* briefForThread(
          { threadId, since: "1970-01-01T00:00:00.000Z", until: "2026-12-11T11:10:00.000Z" },
          services,
        );
        assert.strictEqual(calls[0]?.summary, "Keep SSO");
        assert.deepStrictEqual(
          calls[0]?.messages.map((message) => message.text),
          ["Started while away, finished after reopening.", "Sent after reopening."],
        );
      }),
  );

  it.effect("keeps the original goal when the provider supplies no summary", () =>
    Effect.gen(function* () {
      const { calls, services } = harness({ withoutSummary: true });
      yield* briefForThread(
        { threadId, since: "1970-01-01T00:00:00.000Z", until: "2026-12-11T12:00:00.000Z" },
        services,
      );
      assert.strictEqual(calls[0]?.summary, undefined);
      assert.strictEqual(calls[0]?.messages[0]?.text, "Fix login.");
      assert.strictEqual(calls[0]?.messages.at(-1)?.text, "Sent after reopening.");
    }),
  );

  it.effect("briefs only the settled messages the marker covers, notices labelled", () =>
    Effect.gen(function* () {
      const { calls, services } = harness();
      const result = yield* briefForThread(
        { threadId, since: "2026-12-11T10:30:00.000Z", until: "2026-12-11T11:10:00.000Z" },
        services,
      );
      assert.deepStrictEqual(result, { brief: "- The agent fixed it." });
      assert.strictEqual(calls.length, 1);
      assert.strictEqual(calls[0]?.cwd, "/worktree");
      assert.strictEqual(calls[0]?.threadTitle, "Fix login");
      assert.deepStrictEqual(calls[0]?.messages, [
        { role: "assistant", text: "Looking, then a long answer." },
        { role: "assistant", text: "Fixed it." },
        {
          role: "user",
          text: "(Automatic notice, not written by the person) Tests passed\nTask finished.",
        },
      ]);
    }),
  );

  it.effect("says why without asking the model when nothing is new or the switch is off", () =>
    Effect.gen(function* () {
      const quiet = harness();
      assert.deepStrictEqual(
        yield* briefForThread(
          { threadId, since: "2026-12-11T12:00:00.000Z", until: "2026-12-11T12:10:00.000Z" },
          quiet.services,
        ),
        { unavailable: "No new messages since your last visit yet." },
      );
      const off = harness({ enabled: false });
      assert.deepStrictEqual(
        yield* briefForThread(
          { threadId, since: "2026-12-11T10:30:00.000Z", until: "2026-12-11T11:10:00.000Z" },
          off.services,
        ),
        { unavailable: "Summarize thread is turned off in Settings → Labs." },
      );
      assert.strictEqual(quiet.calls.length + off.calls.length, 0);
    }),
  );
});
