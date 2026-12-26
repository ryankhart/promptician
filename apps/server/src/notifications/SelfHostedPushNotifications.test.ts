import { describe, expect, it } from "@effect/vitest";
import {
  EnvironmentId,
  MessageId,
  ProjectId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import type { AgentAwarenessThread } from "../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as Sqlite from "../persistence/Sqlite.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { ProviderRegistry } from "../provider/ProviderRegistry.ts";
import * as FcmSender from "./FcmSender.ts";
import { isSelfHostedPushNotificationPhase } from "./pushNotificationPhase.ts";
import * as SelfHostedPushNotifications from "./SelfHostedPushNotifications.ts";

const NOW = "2026-11-27T12:00:00.000Z";
const THREAD_ID = ThreadId.make("waiting-thread");
const DEVICE = { deviceId: "device-1", pushToken: "token-1", label: "Phone" };

/** A thread whose run finished at the given time and that nobody has settled. */
function finishedThread(completedAt: string, runId = "run-1"): AgentAwarenessThread {
  return {
    id: THREAD_ID,
    projectId: ProjectId.make("project"),
    title: "Fix the build",
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test-model" },
    lineage: { rootThreadId: THREAD_ID, parentThreadId: null, relationshipToParent: null },
    creationSource: "web",
    activeRunId: null,
    latestRunId: RunId.make(runId),
    hasActionableProposedPlan: false,
    lastVisitedAt: null,
    status: "completed",
    activityRunStatus: null,
    pendingRuntimeRequest: null,
    pendingBackgroundTasks: [],
    latestRunCompletedAt: DateTime.makeUnsafe(completedAt),
    latestUserMessageAt: null,
    updatedAt: DateTime.makeUnsafe(completedAt),
    archivedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    snoozedAt: null,
  };
}

function layerTest(options: {
  readonly sent: Array<Readonly<Record<string, string>>>;
  readonly threads: () => ReadonlyArray<AgentAwarenessThread>;
  readonly providers?: () => ReadonlyArray<ServerProvider>;
  readonly result?: FcmSender.FcmSendResult;
}) {
  const threads = {
    getAgentAwarenessSnapshot: () =>
      Effect.sync(() => ({ snapshotSequence: 1, threads: options.threads() })),
    // The awareness fields are all an alert reads besides the latest message.
    getThreadShell: () =>
      Effect.sync(() => (options.threads()[0] ?? null) as OrchestrationV2ThreadShell | null),
    streamDomainEvents: Stream.empty,
  } as unknown as ThreadManagement.ThreadManagementService["Service"];
  return SelfHostedPushNotifications.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Sqlite.layerMemory,
        Layer.succeed(ProviderRegistry, {
          getProviders: Effect.sync(() => options.providers?.() ?? []),
          refreshUsageLimits: () => Effect.void,
        } as unknown as ProviderRegistry["Service"]),
        Layer.succeed(ThreadManagement.ThreadManagementService, threads),
        Layer.succeed(ProjectService.ProjectService, {
          getById: () => Effect.succeedSome({ title: "Project" }),
        } as unknown as ProjectService.ProjectService["Service"]),
        Layer.succeed(ServerEnvironment.ServerEnvironment, {
          getEnvironmentId: Effect.succeed(EnvironmentId.make("env")),
          getDescriptor: Effect.die("unused"),
          setEnvironmentLabel: () => Effect.void,
        }),
        Layer.succeed(FcmSender.FcmSender, {
          send: (input) =>
            Effect.sync(() => {
              options.sent.push(input.data);
              return options.result ?? "sent";
            }),
        }),
      ),
    ),
  );
}

/**
 * Starts the service at NOW. Its reminder timer begins when the layer is built, so moving the
 * test clock from 1970 afterwards would replay every five-minute tick since then.
 */
function atNow<A, E>(
  options: Parameters<typeof layerTest>[0],
  body: Effect.Effect<A, E, SelfHostedPushNotifications.SelfHostedPushNotifications>,
) {
  return TestClock.setTime(Date.parse(NOW)).pipe(
    Effect.andThen(body.pipe(Effect.provide(layerTest(options)))),
  );
}

describe("isSelfHostedPushNotificationPhase", () => {
  it("notifies for actionable and terminal phases", () => {
    for (const phase of [
      "waiting_for_approval",
      "waiting_for_input",
      "completed",
      "failed",
    ] as const) {
      expect(isSelfHostedPushNotificationPhase(phase)).toBe(true);
    }
  });

  it("does not notify for non-actionable phases", () => {
    for (const phase of ["starting", "running", "stale"] as const) {
      expect(isSelfHostedPushNotificationPhase(phase)).toBe(false);
    }
  });
});

describe("alerts", () => {
  it.effect("alerts once when a run finishes, and not again when the thread is renamed", () => {
    const sent: Array<Readonly<Record<string, string>>> = [];
    const running: AgentAwarenessThread = {
      ...finishedThread(NOW),
      status: "running",
      activeRunId: RunId.make("run-1"),
      latestRunCompletedAt: null,
    };
    let thread: AgentAwarenessThread = running;
    const body = Effect.gen(function* () {
      const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
      yield* push.register(DEVICE);
      yield* push.publishThread(THREAD_ID);
      expect(sent).toEqual([]);

      const finished = {
        ...finishedThread("2026-11-27T12:05:00.000Z"),
        latestVisibleMessage: {
          id: MessageId.make("message-1"),
          role: "assistant" as const,
          text: "All done. **Tests pass.**",
          updatedAt: DateTime.makeUnsafe("2026-11-27T12:05:00.000Z"),
        },
      };
      thread = finished;
      yield* push.publishThread(THREAD_ID);
      thread = { ...finished, title: "Fix the build on Windows" };
      yield* push.publishThread(THREAD_ID);
      expect(sent).toEqual([]);
      yield* TestClock.adjust("5 seconds");

      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({
        alert_title: "Fix the build",
        alert_body: "All done. Tests pass.",
        alert_path: "/threads/env/waiting-thread",
        alert_channel: "agent-finished",
      });
    });
    return atNow({ sent, threads: () => [thread] }, body);
  });

  it.effect("stays quiet when the agent settles its thread as the run ends", () => {
    const sent: Array<Readonly<Record<string, string>>> = [];
    let thread: AgentAwarenessThread = {
      ...finishedThread(NOW),
      status: "running",
      activeRunId: RunId.make("run-1"),
      latestRunCompletedAt: null,
    };
    const body = Effect.gen(function* () {
      const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
      yield* push.register(DEVICE);
      yield* push.publishThread(THREAD_ID);
      thread = finishedThread("2026-11-27T12:05:00.000Z");
      yield* push.publishThread(THREAD_ID);
      // A scheduled check that found nothing settles itself a moment after finishing.
      thread = { ...thread, settledOverride: "settled" };
      yield* TestClock.adjust("5 seconds");
      expect(sent).toEqual([]);
    });
    return atNow({ sent, threads: () => [thread] }, body);
  });

  it.effect("still alerts at once when a settled thread's run fails", () => {
    const sent: Array<Readonly<Record<string, string>>> = [];
    let thread: AgentAwarenessThread = {
      ...finishedThread(NOW),
      status: "running",
      activeRunId: RunId.make("run-1"),
      latestRunCompletedAt: null,
    };
    const body = Effect.gen(function* () {
      const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
      yield* push.register(DEVICE);
      yield* push.publishThread(THREAD_ID);
      thread = { ...finishedThread("2026-11-27T12:05:00.000Z"), status: "failed" };
      yield* push.publishThread(THREAD_ID);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ alert_channel: "agent-alerts" });
    });
    return atNow({ sent, threads: () => [thread] }, body);
  });
});

describe("waiting-thread reminders", () => {
  it.effect("reminds a device once per wait, after its interval", () => {
    const sent: Array<Readonly<Record<string, string>>> = [];
    let waiting = [finishedThread("2026-11-27T11:00:00.000Z")];
    const body = Effect.gen(function* () {
      const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
      yield* push.register({ ...DEVICE, remindAfterMinutes: 120 });

      // One hour in: not due yet.
      yield* push.sendDueReminders();
      expect(sent).toEqual([]);

      yield* TestClock.setTime(Date.parse("2026-11-27T13:30:00.000Z"));
      yield* push.sendDueReminders();
      yield* push.sendDueReminders();
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({
        device_id: DEVICE.deviceId,
        alert_title: "A thread is waiting on you",
        alert_body: "Fix the build",
        alert_path: "/threads/env/waiting-thread",
        alert_channel: "agent-reminders",
      });

      // A later run that finishes and waits again earns a new reminder.
      waiting = [finishedThread("2026-11-27T14:00:00.000Z", "run-2")];
      yield* TestClock.setTime(Date.parse("2026-11-27T16:30:00.000Z"));
      yield* push.sendDueReminders();
      expect(sent).toHaveLength(2);
    });
    return atNow({ sent, threads: () => waiting }, body);
  });

  it.effect("keeps a thread due while the environment has no Firebase key", () => {
    const sent: Array<Readonly<Record<string, string>>> = [];
    const options = {
      sent,
      threads: () => [finishedThread("2026-11-27T09:00:00.000Z")],
      result: "not_configured" as FcmSender.FcmSendResult,
    };
    const body = Effect.gen(function* () {
      const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
      yield* push.register({ ...DEVICE, remindAfterMinutes: 60 });
      yield* push.sendDueReminders();
      options.result = "sent";
      yield* push.sendDueReminders();
      expect(sent).toHaveLength(2);
    });
    return atNow(options, body);
  });

  it.effect("does not remind about a settled thread", () => {
    const sent: Array<Readonly<Record<string, string>>> = [];
    const settled: AgentAwarenessThread = {
      ...finishedThread("2026-11-27T09:00:00.000Z"),
      settledOverride: "settled",
    };
    const body = Effect.gen(function* () {
      const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
      yield* push.register({ ...DEVICE, remindAfterMinutes: 60 });
      yield* push.sendDueReminders();
      expect(sent).toEqual([]);
    });
    return atNow({ sent, threads: () => [settled] }, body);
  });

  it.effect("sends no reminders to a device that turned them off", () => {
    const sent: Array<Readonly<Record<string, string>>> = [];
    const body = Effect.gen(function* () {
      const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
      yield* push.register({ ...DEVICE, remindAfterMinutes: null });
      yield* push.sendDueReminders();
      expect(sent).toEqual([]);
    });
    return atNow({ sent, threads: () => [finishedThread("2026-11-27T09:00:00.000Z")] }, body);
  });
});

describe("test notification", () => {
  it.effect("reaches a registered device and names an unknown one", () => {
    const sent: Array<Readonly<Record<string, string>>> = [];
    return Effect.gen(function* () {
      const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
      expect(yield* push.sendTest(DEVICE.deviceId)).toBe("not_registered");
      yield* push.register(DEVICE);
      expect(yield* push.sendTest(DEVICE.deviceId)).toBe("sent");
      expect(sent[0]).toMatchObject({ alert_title: "Notifications are working" });
    }).pipe(Effect.provide(layerTest({ sent, threads: () => [] })));
  });
});

describe("Codex weekly push", () => {
  it.effect(
    "baselines per account, ignores session churn and sends once per scheduled or early refill",
    () => {
      const sent: Array<Readonly<Record<string, string>>> = [];
      let workspaceId = "first";
      let usedPercent = 87;
      let resetsAt = "2026-11-27T12:15:00.000Z";
      let checkedAt = NOW;
      const providers = () => [
        {
          driver: "codex",
          enabled: true,
          installed: true,
          instanceId: "codex",
          auth: { workspaceId },
          usageLimits: {
            checkedAt,
            windows: [
              { kind: "session", usedPercent: checkedAt === NOW ? 100 : 0 },
              { kind: "weekly", usedPercent, resetsAt },
            ],
          },
        } as unknown as ServerProvider,
      ];
      return atNow(
        { sent, providers, threads: () => [] },
        Effect.gen(function* () {
          const push = yield* SelfHostedPushNotifications.SelfHostedPushNotifications;
          yield* push.register(DEVICE);
          yield* TestClock.adjust("5 minutes");
          checkedAt = "2026-11-27T12:10:00.000Z";
          yield* TestClock.adjust("5 minutes");
          expect(sent).toEqual([]);
          checkedAt = "2026-11-27T12:15:00.000Z";
          resetsAt = "2026-12-04T12:15:00.000Z";
          usedPercent = 3;
          yield* TestClock.adjust("10 minutes");
          expect(sent).toHaveLength(1);
          expect(sent[0]).toMatchObject({
            alert_title: "Codex weekly limit reset",
            alert_channel: "agent-alerts",
            alert_path: "/",
            alert_body: "97% of your weekly allowance is available.",
          });
          workspaceId = "second";
          usedPercent = 0;
          checkedAt = "2026-11-27T12:25:00.000Z";
          yield* TestClock.adjust("5 minutes");
          expect(sent).toHaveLength(1);
          workspaceId = "first";
          checkedAt = "2026-11-27T12:30:00.000Z";
          yield* TestClock.adjust("10 minutes");
          expect(sent).toHaveLength(2);
          expect(sent[0]?.alert_id).not.toBe(sent[1]?.alert_id);
        }),
      );
    },
  );
});
