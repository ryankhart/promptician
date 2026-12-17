import { SerializedAsyncQueue } from "../../lib/serialized-async-queue";

// A remount can request its snapshot while the last keystroke is still writing.
const queue = new SerializedAsyncQueue();
const listeners = new Map<string, Map<object, (value: string) => void>>();
const unsaved = new Map<string, string>();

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
