import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Atom from "effect/reactivity/Atom";

// Each kept thread holds a live subscription and its messages in memory.
export const FOREGROUND_SYNCED_THREAD_LIMIT = 30;

type ThreadRef = { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };
type SyncCandidate = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "settledOverride"
  | "deletedAt"
  | "latestUserMessageAt"
  | "latestRun"
  | "updatedAt"
>;

/** The most recently active unsettled threads, in key order so reordering alone changes nothing. */
export function selectForegroundSyncedThreads(
  threads: ReadonlyArray<SyncCandidate>,
  limit: number,
): ReadonlyArray<ThreadRef> {
  return threads
    .filter((thread) => thread.settledOverride !== "settled" && thread.deletedAt === null)
    .map((thread) => ({
      ref: { environmentId: thread.environmentId, threadId: thread.id },
      activityMs: Date.parse(resolveThreadActivityTimestamp(thread) ?? "") || 0,
    }))
    .sort((left, right) => right.activityMs - left.activityMs)
    .slice(0, limit)
    .map(({ ref }) => ref)
    .sort((left, right) => threadKey(left).localeCompare(threadKey(right)));
}

/** While mounted, keeps the listed unsettled threads' detail streams open so opening one shows it caught up. */
export function createForegroundThreadSyncAtom(input: {
  readonly threadsAtom: Atom.Atom<ReadonlyArray<SyncCandidate>>;
  readonly stateAtom: (environmentId: EnvironmentId, threadId: ThreadId) => Atom.Atom<unknown>;
  readonly limit: number;
}) {
  const keptAtom = Atom.make((get) =>
    selectForegroundSyncedThreads(get(input.threadsAtom), input.limit),
  ).pipe(
    Atom.withEquality(
      (a: ReadonlyArray<ThreadRef>, b: ReadonlyArray<ThreadRef>) =>
        a.map(threadKey).join("\n") === b.map(threadKey).join("\n"),
    ),
    Atom.withLabel("mobile-foreground-synced-thread-refs"),
  );

  return Atom.make((get) => {
    const kept = get(keptAtom);
    for (const ref of kept) get.mount(input.stateAtom(ref.environmentId, ref.threadId));
    return kept;
  }).pipe(Atom.withLabel("mobile-foreground-thread-sync"));
}
