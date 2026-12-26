import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { listThreadsNeedingYou, resolveNeedsYouKind, type NeedsYouKind } from "./threadNeedsYou.ts";

const environmentId = EnvironmentId.make("environment-1");
const NOW = "2026-12-06T12:00:00.000Z";

function thread(
  id: string,
  kind: NeedsYouKind | null,
  overrides: Partial<{
    archivedAt: string | null;
    settledOverride: "settled" | "active" | null;
    snoozedUntil: string | null;
    completedAt: string | null;
    updatedAt: string;
    pendingUserInputAt: string;
    subagent: boolean;
  }> = {},
) {
  const threadId = ThreadId.make(id);
  return {
    id: threadId,
    environmentId,
    kind,
    archivedAt: overrides.archivedAt ?? null,
    lineage: {
      rootThreadId: threadId,
      parentThreadId: overrides.subagent ? ThreadId.make("parent") : null,
      relationshipToParent: overrides.subagent ? ("subagent" as const) : null,
    },
    settledOverride: overrides.settledOverride ?? null,
    snoozedUntil: overrides.snoozedUntil ?? null,
    snoozedAt: overrides.snoozedUntil ? "2026-12-06T11:00:00.000Z" : null,
    latestRun:
      overrides.completedAt === undefined
        ? null
        : ({ completedAt: overrides.completedAt } as never),
    updatedAt: overrides.updatedAt ?? "2026-12-06T10:00:00.000Z",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingUserInputAt: overrides.pendingUserInputAt ?? null,
  };
}

function list(threads: ReadonlyArray<ReturnType<typeof thread>>, openId?: string) {
  return listThreadsNeedingYou({
    threads,
    now: NOW,
    kindOf: (candidate) => candidate.kind,
    isExcluded: (candidate) => candidate.id === openId,
  }).map((entry) => `${entry.kind}:${entry.thread.id}`);
}

function shell(overrides: Record<string, unknown> = {}) {
  return {
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    pendingGuestMessageCount: 0,
    runtime: null,
    blockedOnThreadWait: false,
    connectionPhase: "connected",
    remoteWorking: false,
    latestRun: null,
    lastVisitedAt: "2026-12-06T10:00:00.000Z",
    ...overrides,
  } as unknown as Parameters<typeof resolveNeedsYouKind>[0];
}

const finishedRun = (status: string, completedAt: string) => ({
  status,
  completedAt,
  startedAt: completedAt,
  requestedAt: completedAt,
});

describe("resolveNeedsYouKind", () => {
  it("counts questions, approvals and guest requests", () => {
    expect(resolveNeedsYouKind(shell({ hasPendingApprovals: true }))).toBe("approval");
    expect(resolveNeedsYouKind(shell({ hasPendingUserInput: true }))).toBe("input");
    expect(resolveNeedsYouKind(shell({ pendingGuestMessageCount: 2 }))).toBe("request");
  });

  it("counts a failure only until the user opens it", () => {
    const failed = {
      runtime: { status: "failed", lastErrorClass: null },
      latestRun: finishedRun("failed", "2026-12-06T11:00:00.000Z"),
    };
    expect(resolveNeedsYouKind(shell(failed))).toBe("failed");
    expect(
      resolveNeedsYouKind(shell({ ...failed, lastVisitedAt: "2026-12-06T11:30:00.000Z" })),
    ).toBeNull();
    expect(
      resolveNeedsYouKind(
        shell({ ...failed, runtime: { status: "failed", lastErrorClass: "usage_limit" } }),
      ),
    ).toBe("limited");
  });

  it("counts a finished run only until the user opens it", () => {
    const done = { latestRun: finishedRun("completed", "2026-12-06T11:00:00.000Z") };
    expect(resolveNeedsYouKind(shell(done))).toBe("done");
    expect(
      resolveNeedsYouKind(shell({ ...done, lastVisitedAt: "2026-12-06T11:30:00.000Z" })),
    ).toBeNull();
    expect(
      resolveNeedsYouKind(
        shell({ latestRun: finishedRun("interrupted", "2026-12-06T11:00:00.000Z") }),
      ),
    ).toBeNull();
  });

  it("leaves out working and idle threads", () => {
    expect(resolveNeedsYouKind(shell())).toBeNull();
    expect(
      resolveNeedsYouKind(
        shell({
          runtime: { status: "running" },
          latestRun: finishedRun("completed", "2026-12-06T11:00:00.000Z"),
        }),
      ),
    ).toBeNull();
  });
});

describe("listThreadsNeedingYou", () => {
  it("puts questions first, then failures, then finished runs", () => {
    expect(
      list([
        thread("done", "done", { completedAt: "2026-12-06T09:00:00.000Z" }),
        thread("failed", "failed", { completedAt: "2026-12-06T11:00:00.000Z" }),
        thread("idle", null),
        thread("input", "input", { updatedAt: "2026-12-06T11:30:00.000Z" }),
        thread("approval", "approval", { updatedAt: "2026-12-06T11:45:00.000Z" }),
        thread("limited", "limited", { completedAt: "2026-12-06T10:30:00.000Z" }),
      ]),
    ).toEqual([
      "input:input",
      "approval:approval",
      "limited:limited",
      "failed:failed",
      "done:done",
    ]);
  });

  it("lists the thread that has waited longest first within a group", () => {
    expect(
      list([
        thread("newer", "done", { completedAt: "2026-12-06T11:00:00.000Z" }),
        thread("older", "done", { completedAt: "2026-12-06T08:00:00.000Z" }),
      ]),
    ).toEqual(["done:older", "done:newer"]);
  });

  it("counts a question's wait from when it was asked, not the thread's last run", () => {
    expect(
      list([
        thread("asked-now", "input", {
          completedAt: "2026-12-05T09:00:00.000Z",
          pendingUserInputAt: "2026-12-06T11:50:00.000Z",
        }),
        thread("approval", "approval", { updatedAt: "2026-12-06T11:00:00.000Z" }),
      ]),
    ).toEqual(["approval:approval", "input:asked-now"]);
  });

  it("leaves out settled, snoozed, archived, subagent and open threads", () => {
    expect(
      list(
        [
          thread("settled", "done", { settledOverride: "settled", completedAt: NOW }),
          thread("snoozed", "done", { snoozedUntil: "2026-12-07T00:00:00.000Z", completedAt: NOW }),
          thread("archived", "failed", { archivedAt: NOW }),
          thread("child", "input", { subagent: true }),
          thread("open", "approval"),
          thread("kept", "done", { completedAt: NOW }),
        ],
        "open",
      ),
    ).toEqual(["done:kept"]);
  });

  it("keeps a thread whose snooze has ended", () => {
    expect(
      list([
        thread("woke", "done", { snoozedUntil: "2026-12-06T11:00:00.000Z", completedAt: NOW }),
      ]),
    ).toEqual(["done:woke"]);
  });
});
