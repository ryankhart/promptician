import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";

export interface PendingLiveVoiceLaunch {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly view: "focus" | "dock";
  readonly source: "composer" | "assistant";
  readonly armedAt: number;
}

/** Stale armed launches expire so returning to a thread much later never turns the mic on. */
export const PENDING_LIVE_VOICE_LAUNCH_TTL_MS = 20_000;

let pendingLaunch: PendingLiveVoiceLaunch | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function armPendingLiveVoiceStart(
  launch: Omit<PendingLiveVoiceLaunch, "armedAt">,
  now: number = Date.now(),
): void {
  pendingLaunch = { ...launch, armedAt: now };
  notify();
}

export function takePendingLiveVoiceStart(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  now: number = Date.now(),
): PendingLiveVoiceLaunch | null {
  if (pendingLaunch === null) return null;
  if (now - pendingLaunch.armedAt > PENDING_LIVE_VOICE_LAUNCH_TTL_MS) {
    pendingLaunch = null;
    return null;
  }
  if (pendingLaunch.environmentId !== environmentId || pendingLaunch.threadId !== threadId) {
    return null;
  }
  const taken = pendingLaunch;
  pendingLaunch = null;
  return taken;
}

export function clearPendingLiveVoiceStart(): void {
  if (pendingLaunch === null) return;
  pendingLaunch = null;
  notify();
}

export function subscribePendingLiveVoiceStart(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
