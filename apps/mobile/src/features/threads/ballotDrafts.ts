import {
  remainingBallots,
  parseUnfinishedBallots,
  upsertUnfinishedBallot,
  type UnfinishedBallot,
} from "@t3tools/shared/htmlRender";
import { useCallback, useSyncExternalStore } from "react";

import { SerializedAsyncQueue } from "../../lib/serialized-async-queue";

// A remount can request its snapshot while the last keystroke is still writing.
const queue = new SerializedAsyncQueue();
const listeners = new Map<string, Map<object, (value: string) => void>>();
const unsaved = new Map<string, string>();

const EMPTY_UNFINISHED: ReadonlyArray<UnfinishedBallot> = [];
const unfinishedCache = new Map<string, ReadonlyArray<UnfinishedBallot>>();

const unfinishedListeners = new Map<string, Set<() => void>>();
const unfinishedIndexListeners = new Set<() => void>();
const UNFINISHED_PREFIX = "ballot-unfinished-v1:";

const noopUnsubscribe = () => {};

function unfinishedBallotsKey(environmentId: string, threadId: string): string {
  return UNFINISHED_PREFIX + JSON.stringify([environmentId, threadId]);
}

export function ballotTitleFromFileName(name: string): string {
  return name.replace(/\.html$/i, "").trim() || name.trim();
}

function notifyUnfinished(listKey: string): void {
  for (const listener of unfinishedIndexListeners) listener();
  for (const listener of unfinishedListeners.get(listKey) ?? []) {
    listener();
  }
}

export function subscribeUnfinishedIndex(
  publish: (value: ReadonlyMap<string, ReadonlyArray<UnfinishedBallot>>) => void,
) {
  function update() {
    const result = new Map<string, ReadonlyArray<UnfinishedBallot>>();
    for (const [key, ballots] of unfinishedCache) {
      if (!ballots.length) continue;
      const [environmentId, threadId] = JSON.parse(key.slice(UNFINISHED_PREFIX.length));
      result.set(`${environmentId}:${threadId}`, ballots);
    }
    publish(result);
  }
  unfinishedIndexListeners.add(update);
  void queue
    .run(async () => {
      const { Storage } = await import("expo-sqlite/kv-store");
      for (const key of await Storage.getAllKeysAsync()) {
        if (!unfinishedIndexListeners.has(update)) return;
        if (key.startsWith(UNFINISHED_PREFIX)) await loadUnfinishedLocked(key);
      }
      if (unfinishedIndexListeners.has(update)) update();
    })
    .catch(() => console.warn("Could not read unfinished ballots for the widget."));
  return () => {
    unfinishedIndexListeners.delete(update);
  };
}

async function loadUnfinishedLocked(listKey: string): Promise<ReadonlyArray<UnfinishedBallot>> {
  if (unfinishedCache.has(listKey)) return unfinishedCache.get(listKey) ?? EMPTY_UNFINISHED;
  const { Storage } = await import("expo-sqlite/kv-store");
  const list = parseUnfinishedBallots(await Storage.getItemAsync(listKey));
  unfinishedCache.set(listKey, list);
  return list;
}

async function persistUnfinishedList(
  listKey: string,
  list: ReadonlyArray<UnfinishedBallot>,
): Promise<void> {
  const { Storage } = await import("expo-sqlite/kv-store");
  if (list.length === 0 && typeof Storage.removeItemAsync === "function") {
    await Storage.removeItemAsync(listKey);
  } else {
    await Storage.setItemAsync(listKey, JSON.stringify(list));
  }
}

function mutateUnfinished(
  listKey: string,
  transform: (list: ReadonlyArray<UnfinishedBallot>) => ReadonlyArray<UnfinishedBallot>,
): void {
  void queue
    .run(async () => {
      const current = await loadUnfinishedLocked(listKey);
      const next = transform(current);
      if (next === current) return;
      unfinishedCache.set(listKey, next);
      notifyUnfinished(listKey);
      await persistUnfinishedList(listKey, next);
    })
    .catch(() => console.warn("Ballot resume list is only available in memory."));
}

export function readDraft(key: string) {
  return queue
    .run(async () => {
      if (unsaved.has(key)) return unsaved.get(key) ?? null;
      const { Storage } = await import("expo-sqlite/kv-store");
      return Storage.getItemAsync(key);
    })
    .catch(() => null);
}

export function writeDraft(key: string, value: string, source: object) {
  unsaved.set(key, value);
  for (const [view, restore] of listeners.get(key) ?? []) {
    if (view !== source) restore(value);
  }
  void queue
    .run(async () => {
      if (unsaved.get(key) !== value) return;
      const { Storage } = await import("expo-sqlite/kv-store");
      await Storage.setItemAsync(key, value);
      if (unsaved.get(key) === value) unsaved.delete(key);
    })
    .catch(() => console.warn("Ballot draft is only available in memory."));
}

export function subscribeDraft(key: string, view: object, restore: (value: string) => void) {
  const active = listeners.get(key) ?? new Map<object, (value: string) => void>();
  listeners.set(key, active);
  active.set(view, restore);
  return () => {
    active.delete(view);
    if (!active.size) listeners.delete(key);
  };
}

/** Records an edit to a ballot and invalidates any previously accepted Done answer. */
export function recordBallotDraft(
  environmentId: string,
  threadId: string,
  entry: { readonly attachmentId: string; readonly title: string },
): void {
  mutateUnfinished(unfinishedBallotsKey(environmentId, threadId), (list) =>
    upsertUnfinishedBallot(list, entry),
  );
}

/** Tracks the accepted Done answer on an unfinished ballot without removing it. */
export function recordBallotAnswer(
  environmentId: string,
  threadId: string,
  attachmentId: string,
  answer: string,
  title = "",
): void {
  mutateUnfinished(unfinishedBallotsKey(environmentId, threadId), (list) =>
    upsertUnfinishedBallot(list, { attachmentId, answer, title }),
  );
}

/** Clears only unfinished ballots whose tracked Done answer appears in the sent message. */
export function clearSentBallotDrafts(
  environmentId: string,
  threadId: string,
  message: string,
): void {
  const listKey = unfinishedBallotsKey(environmentId, threadId);
  mutateUnfinished(listKey, (list) => remainingBallots(list, message));
}

export function readUnfinishedBallots(
  environmentId: string,
  threadId: string,
): Promise<ReadonlyArray<UnfinishedBallot>> {
  const listKey = unfinishedBallotsKey(environmentId, threadId);
  return queue.run(() => loadUnfinishedLocked(listKey)).catch(() => EMPTY_UNFINISHED);
}

function subscribeUnfinished(listKey: string, listener: () => void): () => void {
  let active = unfinishedListeners.get(listKey);
  if (!active) {
    active = new Set();
    unfinishedListeners.set(listKey, active);
  }
  active.add(listener);
  if (!unfinishedCache.has(listKey)) {
    void queue
      .run(async () => {
        const list = await loadUnfinishedLocked(listKey);
        if (list.length > 0) notifyUnfinished(listKey);
      })
      .catch(() => undefined);
  }
  return () => {
    active.delete(listener);
    if (active.size === 0) unfinishedListeners.delete(listKey);
  };
}

export function useUnfinishedBallots(
  environmentId: string,
  threadId: string,
  enabled = true,
): ReadonlyArray<UnfinishedBallot> {
  const listKey = enabled ? unfinishedBallotsKey(environmentId, threadId) : null;
  const subscribe = useCallback(
    (listener: () => void) =>
      listKey === null ? noopUnsubscribe : subscribeUnfinished(listKey, listener),
    [listKey],
  );
  const getSnapshot = useCallback(
    () =>
      listKey === null ? EMPTY_UNFINISHED : (unfinishedCache.get(listKey) ?? EMPTY_UNFINISHED),
    [listKey],
  );
  return useSyncExternalStore(subscribe, getSnapshot);
}

export function flushBallotDrafts(): Promise<void> {
  return queue.run(async () => undefined);
}

export function resetBallotDraftsMemoryForTest(): void {
  unsaved.clear();
  unfinishedCache.clear();
}
