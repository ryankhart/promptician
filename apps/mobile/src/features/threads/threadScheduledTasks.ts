import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { mSource, msg, part, plural } from "gt-react-native";

import type { MessageResolver } from "../../i18n/messages";

const DAY = 86_400_000;

function localCalendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
}

/** The next run in as few words as fit beside a task title on a phone's one-line status. */
function formatNextRunBriefly(nextRunAt: number, now: number, resolve: MessageResolver): string {
  if (nextRunAt <= now) return resolve(msg("Next run due"));
  const next = new Date(nextRunAt);
  const time = next.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const days = localCalendarDay(next) - localCalendarDay(new Date(now));
  if (days === 0) return resolve(msg`Next ${{ time }}`);
  if (days === 1) return resolve(msg`Next tomorrow ${{ time }}`);
  const day =
    days <= 6
      ? next.toLocaleDateString([], { weekday: "short" })
      : next.toLocaleDateString([], { month: "short", day: "numeric" });
  return resolve(msg`Next ${{ day }} ${{ time }}`);
}

function upcomingAt(task: ScheduledTask): number | null {
  if (!task.enabled || task.nextRunAt === null || task.blockedByPolicy !== undefined) return null;
  const at = Date.parse(task.nextRunAt);
  return Number.isFinite(at) ? at : null;
}

/** The tasks that run in this thread, soonest run first, then the ones with no run coming. */
export function threadScheduledTasks(
  tasks: ReadonlyArray<ScheduledTask>,
  threadId: ThreadId,
): ScheduledTask[] {
  return tasks
    .filter((task) => task.threadId === threadId)
    .sort((left, right) => {
      const leftAt = upcomingAt(left);
      const rightAt = upcomingAt(right);
      if (leftAt === null) return rightAt === null ? 0 : 1;
      return rightAt === null ? -1 : leftAt - rightAt;
    });
}

/**
 * `tasks` in the order `ids` gives, with tasks it doesn't name after them. An open list keeps the
 * order it opened with, so pausing a task doesn't move the rows under the finger.
 */
export function keepTaskOrder(
  tasks: ReadonlyArray<ScheduledTask>,
  ids: ReadonlyArray<string>,
): ScheduledTask[] {
  const rank = (task: ScheduledTask) => {
    const index = ids.indexOf(task.id);
    return index < 0 ? ids.length : index;
  };
  return [...tasks].sort((left, right) => rank(left) - rank(right));
}

export interface ThreadScheduledTasksSummary {
  readonly label: string;
  /** Tasks the label doesn't name. */
  readonly moreCount: number;
}

/** One line for the end of a thread's feed: its next run, or what its tasks are waiting on. */
export function summarizeThreadScheduledTasks(
  sorted: ReadonlyArray<ScheduledTask>,
  now: number,
  resolve: MessageResolver = mSource,
): ThreadScheduledTasksSummary | null {
  const next = sorted[0];
  if (next === undefined) return null;
  const nextAt = upcomingAt(next);
  if (nextAt !== null) {
    return {
      label: resolve(
        msg`${{ nextRun: formatNextRunBriefly(nextAt, now, resolve) }} · ${{ title: next.title }}`,
      ),
      moreCount: sorted.length - 1,
    };
  }
  const count = sorted.length;
  return {
    label: sorted.every((task) => !task.enabled)
      ? resolve(
          msg`${plural(
            { count },
            {
              one: part`${{ count }} scheduled task paused`,
              other: part`${{ count }} scheduled tasks paused`,
            },
          )}`,
        )
      : resolve(
          msg`${plural(
            { count },
            {
              one: part`${{ count }} scheduled task`,
              other: part`${{ count }} scheduled tasks`,
            },
          )}`,
        ),
    moreCount: 0,
  };
}
