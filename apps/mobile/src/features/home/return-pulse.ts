import { useSyncExternalStore } from "react";

export const DEFAULT_RETURN_BLINK_COUNT = 3;
export const DEFAULT_RETURN_PULSE_MS = 750;
type PulseOptions = {
  readonly count: number;
  readonly cycleMs: number;
  readonly fullWidth: boolean;
};
/** The back transition has to finish before the list moves. */
export const RETURN_PULSE_TRANSITION_MS = 350;
/** A reveal whose row never shows up (filtered out, archived) is dropped. */
const REVEAL_EXPIRY_MS = 4_000;
/** Pulse key for the folded Settled shelf header, standing in for a thread inside it. */
export const SETTLED_SHELF_PULSE_KEY = "shelf:settled";

export type PendingReveal = PulseOptions & {
  readonly scroll: boolean;
  readonly threadKey: string;
  /** Don't move the list before this time (the back transition is still running). */
  readonly notBefore: number;
  readonly expiresAt: number;
  /** The thread may have just been settled into the folded shelf: pulse the shelf header if it's on screen. */
  readonly settledShelfFallback: boolean;
};

let lastViewedThreadKey: string | null = null;
let pendingReveal: PendingReveal | null = null;
let pulse: (PulseOptions & { readonly targetKey: string; readonly token: number }) | null = null;
let nextToken = 1;
let clearTimer: ReturnType<typeof setTimeout> | undefined;
const pulseListeners = new Set<() => void>();
const revealListeners = new Set<() => void>();

function notify(listeners: Set<() => void>) {
  for (const listener of listeners) listener();
}

/** The thread screen in front of the list records which thread it shows. */
export function recordThreadViewed(threadKey: string): void {
  lastViewedThreadKey = threadKey;
  if (pulse !== null) {
    clearTimeout(clearTimer);
    pulse = null;
    notify(pulseListeners);
  }
}

/** The list just came back into view: reveal the thread it is returning from, once. */
export function revealReturnTarget(
  {
    scrollToThreadOnBack = false,
    returnPulseMs = DEFAULT_RETURN_PULSE_MS,
    returnPulseFullWidth = false,
    returnBlinkCount = DEFAULT_RETURN_BLINK_COUNT,
  }: {
    scrollToThreadOnBack?: boolean;
    returnPulseMs?: number | undefined;
    returnPulseFullWidth?: boolean;
    returnBlinkCount?: number | undefined;
  } = {},
  now = Date.now(),
): void {
  const threadKey = lastViewedThreadKey;
  lastViewedThreadKey = null;
  if (threadKey === null) return;
  pendingReveal = {
    threadKey,
    notBefore: now + RETURN_PULSE_TRANSITION_MS,
    expiresAt: now + RETURN_PULSE_TRANSITION_MS + REVEAL_EXPIRY_MS,
    settledShelfFallback: true,
    scroll: scrollToThreadOnBack,
    count: returnBlinkCount,
    cycleMs: returnPulseMs,
    fullWidth: returnPulseFullWidth,
  };
  notify(revealListeners);
}

/** Reveal a row as soon as it appears in the list, such as after Undo restores it. */
export function requestThreadReveal(threadKey: string, now = Date.now()): void {
  pendingReveal = {
    threadKey,
    notBefore: now,
    expiresAt: now + REVEAL_EXPIRY_MS,
    settledShelfFallback: false,
    scroll: true,
    count: 1,
    cycleMs: DEFAULT_RETURN_PULSE_MS,
    fullWidth: false,
  };
  notify(revealListeners);
}

export function clearPendingReveal(reveal: PendingReveal): void {
  if (pendingReveal !== reveal) return;
  pendingReveal = null;
  notify(revealListeners);
}

export function usePendingReveal(): PendingReveal | null {
  return useSyncExternalStore(
    (listener) => {
      revealListeners.add(listener);
      return () => {
        revealListeners.delete(listener);
      };
    },
    () => pendingReveal,
  );
}

export function startReturnPulse(key: string, { count, cycleMs, fullWidth }: PulseOptions): void {
  if (count === 0) return;
  pulse = { targetKey: key, count, cycleMs, fullWidth, token: nextToken++ };
  clearTimeout(clearTimer);
  // Unmount the overlay after the cycle (plus slack for a slow frame).
  clearTimer = setTimeout(
    () => {
      pulse = null;
      notify(pulseListeners);
    },
    count * cycleMs + 500,
  );
  notify(pulseListeners);
}

/** Only the affected rows receive a changed snapshot. */
export function useReturnPulse(key: string) {
  return useSyncExternalStore(
    (listener) => {
      pulseListeners.add(listener);
      return () => {
        pulseListeners.delete(listener);
      };
    },
    () => (pulse !== null && pulse.targetKey === key ? pulse : null),
  );
}

export function readPendingRevealForTests(): PendingReveal | null {
  return pendingReveal;
}

export function resetReturnPulseForTests(): void {
  lastViewedThreadKey = null;
  pendingReveal = null;
  pulse = null;
  clearTimeout(clearTimer);
}
