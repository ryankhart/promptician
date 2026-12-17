import {
  remainingBallots,
  parseUnfinishedBallots as parse,
  upsertUnfinishedBallot,
  type UnfinishedBallot as Entry,
} from "@t3tools/shared/htmlRender";
import { useSyncExternalStore } from "react";

const eventName = "t3-ballot-resume";
function snapshot(thread: string) {
  try {
    return localStorage.getItem(eventName + thread);
  } catch {
    return null;
  }
}
function update(thread: string, change: (entries: readonly Entry[]) => readonly Entry[]) {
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
  update(thread, (entries) => upsertUnfinishedBallot(entries, entry));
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
