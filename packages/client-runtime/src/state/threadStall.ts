import * as DateTime from "effect/DateTime";

import type { EnvironmentThreadShell } from "./models.ts";

export type ThreadStallInput = Pick<
  EnvironmentThreadShell,
  | "updatedAt"
  | "runtime"
  | "blockedOnThreadWait"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
  | "runningSubagentCount"
>;

/**
 * When the agent last did something on its active run, in host epoch ms: its latest saved
 * work item or message, else the run's start. Null without an activity time: an older
 * server's `updatedAt` moves with token counts and is held still in lists while a run streams.
 */
export function threadQuietSinceMs(thread: Pick<ThreadStallInput, "runtime">) {
  const runtime = thread.runtime;
  if (runtime === null || runtime.lastAgentActivityAt === undefined) return null;
  const ms = Math.max(
    ...[runtime.lastAgentActivityAt ?? "", runtime.activityStartedAt ?? ""]
      .map((value) => Date.parse(value))
      .filter(Number.isFinite),
  );
  // Math.max of nothing is -Infinity.
  return Number.isFinite(ms) ? ms : null;
}

/** The start of the quiet spell a Stalled row's timer counts, as an ISO time. */
export function threadQuietSince(thread: Pick<ThreadStallInput, "updatedAt" | "runtime">): string {
  const ms = threadQuietSinceMs(thread);
  return ms === null ? thread.updatedAt : DateTime.formatIso(DateTime.makeUnsafe(ms));
}

/**
 * When a working thread counts as stalled, in the host's epoch ms, or null when
 * it can't stall: the flag is off, no run is starting or running (a waiting
 * run waits on background work), or the run waits on the user, on a child
 * thread or on its running subagents.
 */
export function threadStallDeadlineMs(
  thread: ThreadStallInput,
  stalledAfterMinutes: number | null,
): number | null {
  const status = thread.runtime?.status;
  if (stalledAfterMinutes === null || (status !== "starting" && status !== "running")) return null;
  if (
    thread.blockedOnThreadWait === true ||
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    (thread.pendingSubagentRequest ?? null) !== null ||
    (thread.runningSubagentCount ?? 0) > 0
  ) {
    return null;
  }
  const quietSinceMs = threadQuietSinceMs(thread);
  return quietSinceMs === null ? null : quietSinceMs + stalledAfterMinutes * 60_000;
}

/** Whether the thread has been quiet past its stall deadline at host time `serverNowMs`. */
export function isThreadStalled(
  thread: ThreadStallInput,
  stalledAfterMinutes: number | null,
  serverNowMs: number,
): boolean {
  const deadlineMs = threadStallDeadlineMs(thread, stalledAfterMinutes);
  return deadlineMs !== null && serverNowMs >= deadlineMs;
}
