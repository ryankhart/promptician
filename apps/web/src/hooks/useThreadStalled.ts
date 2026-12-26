import { useAtomValue } from "@effect/atom-react";
import { toServerClock } from "@t3tools/client-runtime/clock";
import {
  threadStallDeadlineMs,
  type ThreadStallInput,
} from "@t3tools/client-runtime/state/thread-stall";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";

import { serverEnvironment } from "~/state/server";
import { useDeadlinePassed } from "./useDeadline";

/**
 * Whether a working thread has gone quiet past its host's Stalled threshold.
 * One timer per deadline, so a busy thread costs nothing until it goes quiet.
 */
export function useThreadStalled(
  thread: ThreadStallInput & { readonly environmentId: EnvironmentId },
): boolean {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(thread.environmentId));
  const minutes = (settings ?? DEFAULT_SERVER_SETTINGS).stalledTurnFlagMinutes;
  const hostDeadlineMs = threadStallDeadlineMs(thread, minutes);
  // The deadline is on the host's clock; the timer runs on this one, and
  // toServerClock(id, 0) is how far the host's clock runs ahead of it.
  return useDeadlinePassed(
    hostDeadlineMs === null ? null : hostDeadlineMs - toServerClock(thread.environmentId, 0),
  );
}
