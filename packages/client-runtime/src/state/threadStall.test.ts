import { type RunId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import type { ThreadRuntimeSummary } from "./models.ts";
import { v2Now, v2ThreadShell } from "./orchestrationV2TestFixtures.ts";
import { sameQuietThread } from "./threadShell.ts";
import {
  isThreadStalled,
  QUIET_AGENT_ACTIVITY_STEP_MS,
  threadQuietSince,
  threadStallDeadlineMs,
  type ThreadStallInput,
} from "./threadStall.ts";

const RUN_STARTED = "2026-12-06T10:00:00.000Z";
const LAST_EVENT = "2026-12-06T10:05:00.000Z";
const minutesAfterLastEvent = (minutes: number) => Date.parse(LAST_EVENT) + minutes * 60_000;
/** When a 10-minute flag shows for a thread last active at LAST_EVENT. */
const TEN_MINUTE_DEADLINE = minutesAfterLastEvent(10) + QUIET_AGENT_ACTIVITY_STEP_MS;

function runtime(status: ThreadRuntimeSummary["status"]): ThreadRuntimeSummary {
  return {
    status,
    activeRunId: "run-1" as RunId,
    activityStartedAt: RUN_STARTED,
    providerInstanceId: ProviderInstanceId.make("claudeAgent"),
    providerName: null,
    lastError: null,
    lastAgentActivityAt: LAST_EVENT,
    updatedAt: LAST_EVENT,
  };
}

const working: ThreadStallInput = {
  updatedAt: LAST_EVENT,
  runtime: runtime("running"),
  blockedOnThreadWait: false,
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  pendingSubagentRequest: null,
};

describe("isThreadStalled", () => {
  it("flags a running thread only once it has been quiet for the threshold", () => {
    expect(isThreadStalled(working, 10, minutesAfterLastEvent(10))).toBe(false);
    expect(isThreadStalled(working, 10, TEN_MINUTE_DEADLINE - 1)).toBe(false);
    expect(isThreadStalled(working, 10, TEN_MINUTE_DEADLINE)).toBe(true);
    expect(threadStallDeadlineMs(working, 10)).toBe(TEN_MINUTE_DEADLINE);
  });

  it("never flags early from an activity time a list held back", () => {
    // Lists keep the older time through steps under QUIET_AGENT_ACTIVITY_STEP_MS, so the
    // agent may really have acted that long after the time this row still shows.
    const realLastStepMs = Date.parse(LAST_EVENT) + QUIET_AGENT_ACTIVITY_STEP_MS - 1;
    const deadline = threadStallDeadlineMs(working, 1);
    expect(deadline).not.toBeNull();
    expect((deadline ?? 0) - realLastStepMs).toBeGreaterThanOrEqual(60_000);
  });

  it("clears as soon as the agent does something new", () => {
    const active = {
      ...working,
      runtime: { ...runtime("running"), lastAgentActivityAt: "2026-12-06T10:14:00.000Z" },
    };
    expect(isThreadStalled(active, 10, TEN_MINUTE_DEADLINE)).toBe(false);
  });

  it("ignores provider bookkeeping that only moves updatedAt", () => {
    // Codex reports token counts about every 30 seconds through a silent command.
    const ticking = { ...working, updatedAt: "2026-12-06T10:14:30.000Z" };
    expect(isThreadStalled(ticking, 10, TEN_MINUTE_DEADLINE)).toBe(true);
    expect(threadQuietSince(ticking)).toBe(LAST_EVENT);
  });

  it("never flags a thread from a server that doesn't send the activity time", () => {
    // Its updatedAt moves with token counts and lists hold it still while a run streams.
    const { lastAgentActivityAt: _omitted, ...olderRuntime } = runtime("running");
    const older = { ...working, runtime: olderRuntime };
    expect(threadStallDeadlineMs(older, 10)).toBeNull();
    expect(isThreadStalled(older, 10, minutesAfterLastEvent(600))).toBe(false);
  });

  it("is off when the setting is off", () => {
    expect(isThreadStalled(working, null, minutesAfterLastEvent(600))).toBe(false);
  });

  it.each([
    ["the run ended", { runtime: runtime("completed") }],
    ["the run waits on background work", { runtime: runtime("waiting") }],
    ["there is no run", { runtime: null }],
    ["it waits on an approval", { hasPendingApprovals: true }],
    ["it waits on the user's answer", { hasPendingUserInput: true }],
    ["a subagent waits on the user", { pendingSubagentRequest: "approval" as const }],
    ["it waits on a child thread", { blockedOnThreadWait: true }],
    ["its subagents are still running", { runningSubagentCount: 1 }],
  ])("never flags a thread when %s", (_case, change) => {
    expect(isThreadStalled({ ...working, ...change }, 10, minutesAfterLastEvent(600))).toBe(false);
  });

  it("dates a run with no work items yet from its start", () => {
    const quiet = { ...working, runtime: { ...runtime("running"), lastAgentActivityAt: null } };
    expect(threadStallDeadlineMs(quiet, 1)).toBe(
      Date.parse(RUN_STARTED) + 60_000 + QUIET_AGENT_ACTIVITY_STEP_MS,
    );
  });
});

describe("sameQuietThread with agent activity", () => {
  const busy = { ...v2ThreadShell, status: "running" as const, lastAgentActivityAt: v2Now };
  const movedBy = (seconds: number) => ({
    ...busy,
    lastAgentActivityAt: DateTime.add(v2Now, { seconds }),
  });

  it("holds a running thread's row through small activity steps", () => {
    expect(sameQuietThread(busy, movedBy(10), true)).toBe(true);
  });

  it("redraws the row once activity moves far enough to matter to a Stalled flag", () => {
    expect(sameQuietThread(busy, movedBy(30), true)).toBe(false);
    expect(sameQuietThread(busy, movedBy(120), true)).toBe(false);
    expect(sameQuietThread(busy, { ...busy, lastAgentActivityAt: null }, true)).toBe(false);
  });
});
