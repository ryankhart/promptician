import { useAtomValue } from "@effect/atom-react";
import { toServerClock } from "@t3tools/client-runtime/clock";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { isThreadStalled } from "@t3tools/client-runtime/state/thread-stall";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { TriangleAlertIcon } from "lucide-react";

import { useNowSecond } from "~/hooks/useNowSecond";
import { environmentServerConfigsAtom } from "~/state/server";
import type { SidebarThreadSummary } from "~/types";

/**
 * How many Working threads are stalled, shown on the shelf header so a folded
 * shelf still says so. Rows flag themselves; this only counts them.
 */
export function WorkingShelfStalledNote(props: {
  readonly threads: ReadonlyArray<SidebarThreadSummary>;
}) {
  const gt = useGT();
  const configs = useAtomValue(environmentServerConfigsAtom);
  // Shares the clock the rows' working timers already run on.
  const nowMs = useNowSecond();
  const count = props.threads.filter(
    (thread) =>
      resolveThreadListStatus(thread) === "working" &&
      isThreadStalled(
        thread,
        (configs.get(thread.environmentId)?.settings ?? DEFAULT_SERVER_SETTINGS)
          .stalledTurnFlagMinutes,
        toServerClock(thread.environmentId, nowMs),
      ),
  ).length;
  if (count === 0) return null;
  return (
    <span
      data-testid="sidebar-working-stalled-count"
      className="inline-flex shrink-0 items-center gap-1 font-medium tracking-normal normal-case text-warning-foreground"
    >
      <TriangleAlertIcon aria-hidden className="size-3" />
      {gt({ context: "sidebar Working section: threads with no agent activity for a while" })`${{
        count,
      }} stalled`}
    </span>
  );
}
