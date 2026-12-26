// Custom build: one list of every thread that waits on the user, across all projects.
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";

import type { EnvironmentThreadShell } from "./models.ts";
import { effectiveSnoozed, type ThreadSnoozeShell } from "./threadSettled.ts";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListRowStatusInput,
} from "./threadStatus.ts";

/** Why a thread waits on the user. */
export type NeedsYouKind = "approval" | "input" | "request" | "limited" | "failed" | "done";

/** Questions first, then failures, then finished runs the user hasn't opened. */
const NEEDS_YOU_RANK: Record<NeedsYouKind, number> = {
  approval: 0,
  input: 0,
  request: 0,
  limited: 1,
  failed: 1,
  done: 2,
};

/**
 * Why a thread waits on the user, from the same row status the sidebar and the phone list show:
 * a failure the user already opened has settled to ready, and a ready thread counts only when it
 * finished a run the user hasn't opened since.
 */
export function resolveNeedsYouKind(thread: ThreadListRowStatusInput): NeedsYouKind | null {
  const status = resolveThreadListRowStatus(thread);
  switch (status) {
    case "approval":
    case "input":
    case "request":
    case "limited":
    case "failed":
      return status;
    case "ready":
      return hasUnseenCompletion(thread) ? "done" : null;
    default:
      return null;
  }
}

type NeedsYouThreadInput = Pick<
  EnvironmentThreadShell,
  "id" | "environmentId" | "archivedAt" | "lineage" | "settledOverride" | "latestRun" | "updatedAt"
> &
  ThreadSnoozeShell;

export interface ThreadNeedingYou<T> {
  readonly thread: T;
  readonly kind: NeedsYouKind;
  /** When it started waiting, in ms: when its request arrived or its run ended, else its last update. */
  readonly sinceMs: number;
}

function parseMs(value: string | null | undefined): number | null {
  if (value == null) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

const ASKS: ReadonlySet<NeedsYouKind> = new Set(["approval", "input", "request"]);

function waitingSinceMs(thread: NeedsYouThreadInput, kind: NeedsYouKind): number {
  const request = thread.source?.pendingRuntimeRequest;
  const askedAt = ASKS.has(kind)
    ? (parseMs(thread.pendingUserInputAt) ??
      (request == null ? null : parseMs(DateTime.formatIso(request.createdAt))))
    : parseMs(thread.latestRun?.completedAt);
  return askedAt ?? parseMs(thread.updatedAt) ?? 0;
}

/**
 * Every listed thread that waits on the user, most urgent first: approvals, questions and guest
 * requests, then failures and usage limits, then finished runs not yet opened. Within a group the
 * thread that has waited longest comes first. Archived, settled and snoozed threads never count,
 * and neither do threads `isExcluded` names, such as the one already open.
 */
export function listThreadsNeedingYou<T extends NeedsYouThreadInput>(input: {
  readonly threads: readonly T[];
  readonly now: string;
  readonly kindOf: (thread: T) => NeedsYouKind | null;
  readonly isExcluded?: (thread: T) => boolean;
  /** Environments whose threads can be settled or snoozed; all of them when left out. */
  readonly settlementEnvironmentIds?: ReadonlySet<string>;
  readonly snoozeEnvironmentIds?: ReadonlySet<string>;
}): ThreadNeedingYou<T>[] {
  const entries: ThreadNeedingYou<T>[] = [];
  for (const thread of input.threads) {
    if (thread.archivedAt !== null || !isListedThreadLineage(thread.lineage)) continue;
    if (
      (input.settlementEnvironmentIds?.has(thread.environmentId) ?? true) &&
      thread.settledOverride === "settled"
    ) {
      continue;
    }
    if (
      (input.snoozeEnvironmentIds?.has(thread.environmentId) ?? true) &&
      effectiveSnoozed(thread, { now: input.now })
    ) {
      continue;
    }
    if (input.isExcluded?.(thread) === true) continue;
    const kind = input.kindOf(thread);
    if (kind === null) continue;
    const sinceMs = waitingSinceMs(thread, kind);
    entries.push({ thread, kind, sinceMs });
  }
  // Hermes (the phone) lacks Array.prototype.toSorted.
  return entries.sort(
    (left, right) =>
      NEEDS_YOU_RANK[left.kind] - NEEDS_YOU_RANK[right.kind] ||
      left.sinceMs - right.sinceMs ||
      `${left.thread.environmentId}:${left.thread.id}`.localeCompare(
        `${right.thread.environmentId}:${right.thread.id}`,
      ),
  );
}
