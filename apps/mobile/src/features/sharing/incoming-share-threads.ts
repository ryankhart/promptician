import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  filterSearchableThreads,
  threadSearchSubject,
} from "@t3tools/client-runtime/state/thread-search";
import { threadRecentUse } from "@t3tools/shared/paletteSearch";

/** Threads the share picker offers: on a connected machine, most recently used first. */
export const SHARE_TARGET_THREAD_LIMIT = 6;

export function shareTargetThreads<T extends EnvironmentThreadShell>(
  threads: ReadonlyArray<T>,
  options: {
    readonly connectedEnvironmentIds: ReadonlySet<EnvironmentId>;
    readonly searchText: string;
  },
): T[] {
  const query = options.searchText.trim().toLocaleLowerCase();
  return filterSearchableThreads(threads)
    .filter(
      (thread) =>
        thread.deletedAt === null &&
        options.connectedEnvironmentIds.has(thread.environmentId) &&
        (query === "" || thread.title.toLocaleLowerCase().includes(query)),
    )
    .map((thread) => ({ thread, recent: threadRecentUse(threadSearchSubject(thread, null)) }))
    .sort((left, right) => right.recent - left.recent)
    .slice(0, SHARE_TARGET_THREAD_LIMIT)
    .map(({ thread }) => thread);
}
