import { ScheduledTaskId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { describe, expect, it } from "vite-plus/test";

import {
  keepTaskOrder,
  summarizeThreadScheduledTasks,
  threadScheduledTasks,
} from "./threadScheduledTasks";

const THREAD = ThreadId.make("thread-1");
const NOW = new Date(2026, 10, 27, 20, 0, 0).getTime();
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

function task(
  title: string,
  overrides: Partial<Pick<ScheduledTask, "enabled" | "nextRunAt" | "threadId" | "schedule">> & {
    readonly blockedByPolicy?: string;
  } = {},
): ScheduledTask {
  return {
    id: ScheduledTaskId.make(`task-${title}`),
    title,
    enabled: true,
    threadId: THREAD,
    nextRunAt: null,
    schedule: { type: "once", runAt: at(1) },
    ...overrides,
  } as ScheduledTask;
}

describe("threadScheduledTasks", () => {
  it("keeps this thread's tasks, soonest run first and tasks with no run coming last", () => {
    const sorted = threadScheduledTasks(
      [
        task("paused", { enabled: false, nextRunAt: at(1) }),
        task("later", { nextRunAt: at(40) }),
        task("elsewhere", { nextRunAt: at(1), threadId: ThreadId.make("thread-2") }),
        task("unbound", { nextRunAt: at(1), threadId: null }),
        task("blocked", { nextRunAt: at(2), blockedByPolicy: "Webhooks are off" }),
        task("soonest", { nextRunAt: at(12) }),
      ],
      THREAD,
    );
    expect(sorted.map((entry) => entry.title)).toEqual(["soonest", "later", "paused", "blocked"]);
  });
});

describe("keepTaskOrder", () => {
  it("keeps the rows where they were when a task is paused, and adds new tasks at the end", () => {
    const before = threadScheduledTasks(
      [task("first", { nextRunAt: at(1) }), task("second", { nextRunAt: at(2) })],
      THREAD,
    );
    const after = threadScheduledTasks(
      [
        task("new", { nextRunAt: at(0.5) }),
        task("first", { enabled: false, nextRunAt: null }),
        task("second", { nextRunAt: at(2) }),
      ],
      THREAD,
    );
    expect(after.map((entry) => entry.title)).toEqual(["new", "second", "first"]);
    expect(
      keepTaskOrder(
        after,
        before.map((entry) => entry.id),
      ).map((entry) => entry.title),
    ).toEqual(["first", "second", "new"]);
  });
});

describe("summarizeThreadScheduledTasks", () => {
  const summarize = (tasks: ScheduledTask[]) =>
    summarizeThreadScheduledTasks(threadScheduledTasks(tasks, THREAD), NOW);

  it("says nothing for a thread without scheduled tasks", () => {
    expect(summarize([task("elsewhere", { threadId: ThreadId.make("thread-2") })])).toBeNull();
  });

  it("names the next run and counts every other task, paused ones included", () => {
    const next = new Date(NOW + 12 * 3_600_000).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
    expect(
      summarize([
        task("Weekly tidy-up", { nextRunAt: at(32) }),
        task("Paused check", { enabled: false, nextRunAt: at(1) }),
        task("Check #8 duplicate run", { nextRunAt: at(12) }),
      ]),
    ).toEqual({
      label: `Next tomorrow ${next} · Check #8 duplicate run`,
      moreCount: 2,
    });
  });

  it("leaves the count off when the next run is the only task", () => {
    const time = (hours: number, options: Intl.DateTimeFormatOptions = {}) =>
      new Date(NOW + hours * 3_600_000).toLocaleString([], options);
    const clock = { hour: "numeric", minute: "2-digit" } as const;
    expect(summarize([task("Only", { nextRunAt: at(0.5) })])).toEqual({
      label: `Next ${time(0.5, clock)} · Only`,
      moreCount: 0,
    });
    expect(summarize([task("Only", { nextRunAt: at(60) })])?.label).toBe(
      `Next ${time(60, { weekday: "short" })} ${time(60, clock)} · Only`,
    );
    expect(summarize([task("Only", { nextRunAt: at(300) })])?.label).toBe(
      `Next ${time(300, { month: "short", day: "numeric" })} ${time(300, clock)} · Only`,
    );
    expect(summarize([task("Only", { nextRunAt: at(-1) })])?.label).toBe("Next run due · Only");
  });

  it("says the tasks are paused when none is switched on", () => {
    expect(
      summarize([task("a", { enabled: false, nextRunAt: at(1) }), task("b", { enabled: false })]),
    ).toEqual({ label: "2 scheduled tasks paused", moreCount: 0 });
    expect(summarize([task("a", { enabled: false })])?.label).toBe("1 scheduled task paused");
  });

  it("counts the tasks when one is on but has no run coming", () => {
    expect(
      summarize([
        task("hook", { schedule: { type: "webhook" } as ScheduledTask["schedule"] }),
        task("paused", { enabled: false }),
      ]),
    ).toEqual({ label: "2 scheduled tasks", moreCount: 0 });
  });
});
