import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { hashTelemetryId } from "@t3tools/shared/telemetryId";
// @ts-expect-error Vitest is provided by the repository test runner, not this package.
import { describe, expect, it } from "vitest";

import {
  type WaitingThread,
  alertData,
  dueReminders,
  reminderAlert,
} from "./selfHostedPushPayloads.ts";

const HOUR = 60 * 60_000;
const now = 100 * HOUR;

function waitingThread(id: string, hoursWaiting: number, identity = "completed:run:1") {
  return {
    threadId: ThreadId.make(id),
    identity,
    title: `Thread ${id}`,
    deepLink: `/threads/env/${id}`,
    waitingSinceMs: now - hoursWaiting * HOUR,
  } satisfies WaitingThread;
}

describe("dueReminders", () => {
  it("picks threads past the interval that this wait has not reminded about", () => {
    const due = dueReminders({
      waiting: [
        waitingThread("fresh", 1),
        waitingThread("reminded", 5),
        waitingThread("waiting-again", 4, "completed:run:2"),
        waitingThread("oldest", 9),
      ],
      remindAfterMinutes: 120,
      reminded: new Map([
        ["reminded", "completed:run:1"],
        ["waiting-again", "completed:run:1"],
      ]),
      nowMs: now,
    });
    expect(due.map((thread) => thread.threadId)).toEqual(["oldest", "waiting-again"]);
  });
});

describe("reminderAlert", () => {
  it("opens the one waiting thread", () => {
    expect(reminderAlert([waitingThread("a", 3)], now)).toMatchObject({
      title: "A thread is waiting on you",
      body: "Thread a",
      path: "/threads/env/a",
      channel: "agent-reminders",
    });
  });

  it("puts every due thread in one notification that opens the list", () => {
    const due = ["a", "b", "c", "d", "e", "f", "g"].map((id) => waitingThread(id, 3));
    expect(reminderAlert(due, now)).toMatchObject({
      title: "7 threads are waiting on you",
      body: "Thread a\nThread b\nThread c\nThread d\nThread e\nand 2 more",
      path: "/",
    });
  });

  it("sends nothing when no thread is due", () => {
    expect(reminderAlert([], now)).toBeNull();
  });
});

describe("alertData", () => {
  it("addresses the phone the way its native handler checks", () => {
    const data = alertData({
      deviceId: "device-1",
      alert: { id: "alert-1", title: "T", body: "B", path: "/", channel: "agent-finished" },
      nowMs: now,
    });
    expect(data).toMatchObject({
      t3_kind: "agent_activity",
      device_id: "device-1",
      user_hash: hashTelemetryId("self-hosted:device-1"),
      updated_at: String(now),
      alert_id: "alert-1",
      alert_channel: "agent-finished",
    });
  });
});
