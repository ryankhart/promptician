import * as DateTime from "effect/DateTime";

import type { EnvironmentThreadShell } from "./models.ts";

/**
 * A running thread's agent-activity time moves with every streamed step. Lists treat moves
 * under this as quiet and keep the older time, so they redraw a busy thread at most about this
 * often; the stall deadline adds it back so a held time never flags a thread early.
 */
export const QUIET_AGENT_ACTIVITY_STEP_MS = 30_000;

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
 * Host epoch ms when a working thread counts as stalled, padded by the list's hold step so a
 * held activity time never flags early. Null when the flag is off, no run is starting or
 * running, or the run waits on the user, a child thread or its running subagents.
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
  return quietSinceMs === null
    ? null
    : quietSinceMs + stalledAfterMinutes * 60_000 + QUIET_AGENT_ACTIVITY_STEP_MS;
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
