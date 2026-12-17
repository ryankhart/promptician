import { remainingBallots } from "@t3tools/shared/htmlRender";
import { useSyncExternalStore } from "react";

interface Entry {
  readonly attachmentId: string;
  readonly title: string;
  readonly answer?: string;
}

const eventName = "t3-ballot-resume";
function snapshot(thread: string) {
  try {
    return localStorage.getItem(eventName + thread);
  } catch {
    return null;
  }
}
function parse(raw: string | null): Entry[] {
  if (!raw) return [];
  try {
    const entries: unknown = JSON.parse(raw);
    return Array.isArray(entries)
      ? entries.filter(
          (item) =>
            typeof item?.attachmentId === "string" &&
            typeof item.title === "string" &&
            (item.answer === undefined || typeof item.answer === "string"),
        )
      : [];
  } catch {
    return [];
  }
}
function update(thread: string, change: (entries: Entry[]) => readonly Entry[]) {
  const raw = snapshot(thread);
  const entries = parse(raw);
  const next = change(entries);
  if (next === entries) return;
  try {
    if (next.length) localStorage.setItem(eventName + thread, JSON.stringify(next));
    else localStorage.removeItem(eventName + thread);
    window.dispatchEvent(new Event(eventName));
  } catch {
    /* The underlying draft has its own storage error notification. */
  }
}
export function rememberBallot(thread: string, entry: Entry) {
  update(thread, (entries) => {
    const current = entries.find((item) => item.attachmentId === entry.attachmentId);
    if (current && current.answer === entry.answer && current.title === entry.title) return entries;
    return [entry, ...entries.filter((item) => item !== current)];
  });
}
export function ballotMessageSent(thread: string, message: string) {
  update(thread, (entries) => remainingBallots(entries, message));
}
function subscribe(listener: () => void) {
  window.addEventListener(eventName, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(eventName, listener);
    window.removeEventListener("storage", listener);
  };
}
export function useUnfinishedBallots(thread: string) {
  return parse(useSyncExternalStore(subscribe, () => snapshot(thread)));
}
