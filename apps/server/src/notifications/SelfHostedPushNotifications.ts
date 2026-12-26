import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  SelfHostedPushDeviceRegistration,
  SelfHostedPushTestResult,
} from "@t3tools/contracts/environmentHttp";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { type AgentAwarenessState, projectThreadAwarenessV2 } from "@t3tools/shared/agentAwareness";
import { hashTelemetryId } from "@t3tools/shared/telemetryId";
import { makeDrainableWorker } from "@t3tools/shared/DrainableWorker";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlSchema from "effect/sql/SqlSchema";

import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import type { AgentAwarenessThread } from "../orchestration-v2/ProjectionStore.ts";
import { makeForegroundWorkTracker } from "../orchestration-v2/foregroundWork.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { ProviderRegistry } from "../provider/ProviderRegistry.ts";
import { shouldPublishAgentAwarenessEvent } from "../relay/AgentAwarenessRelay.ts";
import { forkParked } from "../serverActivation.ts";
import * as FcmSender from "./FcmSender.ts";
import { isSelfHostedPushNotificationPhase } from "./pushNotificationPhase.ts";
import {
  type SelfHostedPushAlert,
  type WaitingThread,
  alertData,
  alertForState,
  dueReminders,
  reminderAlert,
  reminderIdentity,
  testAlert,
} from "./selfHostedPushPayloads.ts";

const REMINDER_CHECK_INTERVAL = "5 minutes";
const SETTLE_GRACE = "5 seconds";

const PushDeviceRow = Schema.Struct({
  deviceId: Schema.String,
  pushToken: Schema.String,
  remindAfterMinutes: Schema.NullOr(Schema.Number),
});
type PushDeviceRow = typeof PushDeviceRow.Type;

export class SelfHostedPushNotifications extends Context.Service<
  SelfHostedPushNotifications,
  {
    readonly register: (
      input: SelfHostedPushDeviceRegistration,
    ) => Effect.Effect<void, SelfHostedPushNotificationError>;
    readonly unregister: (deviceId: string) => Effect.Effect<void, SelfHostedPushNotificationError>;
    /** Alerts every registered device when this thread newly needs the user. */
    readonly publishThread: (threadId: ThreadId) => Effect.Effect<void>;
    /** Sends one notification to a registered device and says why it could not. */
    readonly sendTest: (deviceId: string) => Effect.Effect<SelfHostedPushTestResult["result"]>;
    /** Reminds each device about threads that have waited on the user past its interval. */
    readonly sendDueReminders: () => Effect.Effect<void>;
    readonly start: () => Effect.Effect<void, never, Scope.Scope>;
  }
>()("t3/notifications/SelfHostedPushNotifications") {}

export class SelfHostedPushNotificationError extends Schema.TaggedError<SelfHostedPushNotificationError>()(
  "SelfHostedPushNotificationError",
  { operation: Schema.String, cause: Schema.Defect() },
) {}

function shouldNotify(state: AgentAwarenessState | null): state is AgentAwarenessState {
  return state !== null && isSelfHostedPushNotificationPhase(state.phase);
}

/**
 * One value per thing worth an alert: the phase, the run, and the request it waits on.
 * A new title or model leaves it alone, so renaming a finished thread does not alert again.
 */
function notificationIdentity(
  state: AgentAwarenessState | null,
  thread: Pick<OrchestrationV2ThreadShell, "pendingRuntimeRequest">,
): string {
  if (state === null) return "null";
  return `${reminderIdentity(state)}:${thread.pendingRuntimeRequest?.id ?? ""}`;
}

function terminalWorkSinceStart(thread: OrchestrationV2ThreadShell, startedAt: number): boolean {
  return (
    thread.latestRunCompletedAt != null &&
    DateTime.toEpochMillis(thread.latestRunCompletedAt) > startedAt
  );
}

/** When the thread last needed the user and they were not looking at it. */
function waitingSince(thread: AgentAwarenessThread, state: AgentAwarenessState): number {
  const finished = state.phase === "completed" || state.phase === "failed";
  const since =
    finished && thread.latestRunCompletedAt != null
      ? DateTime.toEpochMillis(thread.latestRunCompletedAt)
      : Date.parse(state.updatedAt);
  return Math.max(
    since,
    thread.lastVisitedAt == null ? 0 : DateTime.toEpochMillis(thread.lastVisitedAt),
  );
}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const environment = yield* ServerEnvironment.ServerEnvironment;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const projects = yield* ProjectService.ProjectService;
  const providers = yield* ProviderRegistry;
  const fcm = yield* FcmSender.FcmSender;
  const startedAt = (yield* DateTime.now).epochMilliseconds;
  const scope = yield* Effect.scope;
  const lastStateByThread = yield* Ref.make(new Map<ThreadId, string>());

  // Not numbered migrations: MT Code renumbers upstream's into the next free id on every
  // merge, so an id taken here would collide and one of the two would never run.
  yield* sql`
    CREATE TABLE IF NOT EXISTS fcm_push_devices (
      device_id TEXT PRIMARY KEY NOT NULL,
      push_token TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      remind_after_minutes INTEGER,
      updated_at TEXT NOT NULL
    )
  `.pipe(Effect.orDie);
  yield* sql`
    CREATE TABLE IF NOT EXISTS fcm_push_reminders (
      device_id TEXT NOT NULL,
      thread_id TEXT NOT NULL,
      identity TEXT NOT NULL,
      PRIMARY KEY (device_id, thread_id)
    )
  `.pipe(Effect.orDie);

  yield* sql`
    CREATE TABLE IF NOT EXISTS fcm_codex_weekly (
      device_id TEXT NOT NULL REFERENCES fcm_push_devices(device_id) ON DELETE CASCADE,
      account TEXT NOT NULL,
      checked INTEGER NOT NULL,
      deadline INTEGER,
      used REAL NOT NULL,
      PRIMARY KEY (device_id, account)
    )
  `.pipe(Effect.orDie);

  const upsertDevice = SqlSchema.void({
    Request: Schema.Struct({
      deviceId: Schema.String,
      pushToken: Schema.String,
      label: Schema.String,
      remindAfterMinutes: Schema.NullOr(Schema.Number),
      updatedAt: Schema.String,
    }),
    execute: (input) => sql`
      INSERT INTO fcm_push_devices (device_id, push_token, label, remind_after_minutes, updated_at)
      VALUES (
        ${input.deviceId}, ${input.pushToken}, ${input.label},
        ${input.remindAfterMinutes}, ${input.updatedAt}
      )
      ON CONFLICT(device_id) DO UPDATE SET
        push_token = excluded.push_token,
        label = excluded.label,
        remind_after_minutes = excluded.remind_after_minutes,
        updated_at = excluded.updated_at
    `,
  });
  // push_token is UNIQUE, and the upsert only resolves a device_id conflict: a
  // token re-registered under a new device id would fail the insert and leave
  // the stale row receiving the pushes. The newest registration wins.
  const releasePushToken = SqlSchema.void({
    Request: Schema.Struct({ deviceId: Schema.String, pushToken: Schema.String }),
    execute: ({ deviceId, pushToken }) => sql`
      DELETE FROM fcm_push_devices
      WHERE push_token = ${pushToken} AND device_id <> ${deviceId}
    `,
  });
  const deleteDevice = SqlSchema.void({
    Request: Schema.Struct({ deviceId: Schema.String }),
    execute: ({ deviceId }) => sql`DELETE FROM fcm_push_devices WHERE device_id = ${deviceId}`,
  });
  const deleteDeviceReminders = SqlSchema.void({
    Request: Schema.Struct({ deviceId: Schema.String }),
    execute: ({ deviceId }) => sql`DELETE FROM fcm_push_reminders WHERE device_id = ${deviceId}`,
  });
  const listDevices = SqlSchema.findAll({
    Request: Schema.Struct({}),
    Result: PushDeviceRow,
    execute: () => sql`
      SELECT
        device_id AS "deviceId",
        push_token AS "pushToken",
        remind_after_minutes AS "remindAfterMinutes"
      FROM fcm_push_devices
      ORDER BY updated_at DESC
    `,
  });
  const listReminded = SqlSchema.findAll({
    Request: Schema.Struct({ deviceId: Schema.String }),
    Result: Schema.Struct({ threadId: Schema.String, identity: Schema.String }),
    execute: ({ deviceId }) => sql`
      SELECT thread_id AS "threadId", identity
      FROM fcm_push_reminders
      WHERE device_id = ${deviceId}
    `,
  });
  const markReminded = SqlSchema.void({
    Request: Schema.Struct({
      deviceId: Schema.String,
      threadId: Schema.String,
      identity: Schema.String,
    }),
    execute: (input) => sql`
      INSERT INTO fcm_push_reminders (device_id, thread_id, identity)
      VALUES (${input.deviceId}, ${input.threadId}, ${input.identity})
      ON CONFLICT(device_id, thread_id) DO UPDATE SET identity = excluded.identity
    `,
  });

  const register: SelfHostedPushNotifications["Service"]["register"] = (input) =>
    DateTime.now.pipe(
      Effect.flatMap((now) =>
        releasePushToken({ deviceId: input.deviceId, pushToken: input.pushToken }).pipe(
          Effect.andThen(
            upsertDevice({
              deviceId: input.deviceId,
              pushToken: input.pushToken,
              label: input.label,
              remindAfterMinutes: input.remindAfterMinutes ?? null,
              updatedAt: DateTime.formatIso(now),
            }),
          ),
          sql.withTransaction,
        ),
      ),
      Effect.mapError(
        (cause) => new SelfHostedPushNotificationError({ operation: "register", cause }),
      ),
    );
  const unregister: SelfHostedPushNotifications["Service"]["unregister"] = (deviceId) =>
    deleteDevice({ deviceId }).pipe(
      Effect.andThen(deleteDeviceReminders({ deviceId })),
      sql.withTransaction,
      Effect.mapError(
        (cause) => new SelfHostedPushNotificationError({ operation: "unregister", cause }),
      ),
    );

  const deliver = Effect.fn("SelfHostedPushNotifications.deliver")(function* (
    device: PushDeviceRow,
    alert: SelfHostedPushAlert,
  ) {
    const now = yield* DateTime.now;
    const result = yield* fcm.send({
      token: device.pushToken,
      data: alertData({ deviceId: device.deviceId, alert, nowMs: now.epochMilliseconds }),
    });
    // Firebase no longer knows the token: the app was uninstalled or its data cleared.
    if (result === "unregistered") yield* unregister(device.deviceId);
    return result;
  });

  // Poll even when the phone is closed and no thread is generating tokens.
  const checkWeekly = Effect.fn("SelfHostedPushNotifications.checkWeekly")(function* () {
    const devices = yield* listDevices({});
    if (!devices.length) return;
    const active = (yield* providers.getProviders).filter(
      (row) => row.driver === "codex" && row.enabled && row.installed,
    );
    if (!active.length) return;
    for (const row of active) yield* providers.refreshUsageLimits(row.instanceId);
    for (const row of yield* providers.getProviders) {
      const limits = row.usageLimits;
      if (
        row.driver !== "codex" ||
        !row.enabled ||
        !row.installed ||
        !limits ||
        limits.unavailable ||
        limits.needsUsageAccess
      )
        continue;
      const weekly = limits.windows.find((window) => window.kind === "weekly");
      if (!weekly) continue;
      const { email, workspaceId } = row.auth;
      const account = hashTelemetryId(
        [email ?? workspaceId ?? row.instanceId, workspaceId].join("\0"),
      );
      const checked = Date.parse(limits.checkedAt);
      const deadline = weekly.resetsAt ? Date.parse(weekly.resetsAt) : null;
      if (deadline !== null && deadline <= checked) continue;
      const used = weekly.usedPercent;
      for (const device of devices) {
        const [last] = yield* sql<{ checked: number; deadline: number | null; used: number }>`
          SELECT checked, deadline, used FROM fcm_codex_weekly
          WHERE device_id = ${device.deviceId} AND account = ${account}
        `;
        if (last && checked <= last.checked) continue;
        const advanced =
          last && last.deadline !== null && deadline !== null && deadline > last.deadline;
        const scheduled = last && last.deadline !== null && checked >= last.deadline;
        const refill = last && used < last.used && (used === 0 || advanced);
        if (last && ((scheduled && (advanced || deadline === null)) || refill)) {
          const result = yield* deliver(device, {
            id: hashTelemetryId(`codex-weekly:${account}:${last.checked}`),
            title: "Codex weekly limit reset",
            body: `${Math.round(100 - used)}% of your weekly allowance is available.`,
            channel: "agent-alerts",
            path: "/",
          }).pipe(Effect.orElseSucceed(() => "failed" as const));
          // Keep the old reading so a temporary delivery failure retries next time.
          if (result !== "sent") continue;
        }
        yield* sql`
          INSERT INTO fcm_codex_weekly (device_id, account, checked, deadline, used)
          VALUES (${device.deviceId}, ${account}, ${checked}, ${deadline}, ${used})
          ON CONFLICT(device_id, account) DO UPDATE SET
            checked = excluded.checked, deadline = excluded.deadline, used = excluded.used
        `;
      }
    }
  });

  const publishThreadUnsafe = Effect.fn("SelfHostedPushNotifications.publishThread")(function* (
    threadId: ThreadId,
  ) {
    const threadShell = yield* threads.getThreadShell(threadId);
    if (threadShell === null || threadShell.archivedAt !== null) {
      yield* Ref.update(lastStateByThread, (current) => {
        const next = new Map(current);
        next.delete(threadId);
        return next;
      });
      return;
    }
    const project = yield* projects.getById(threadShell.projectId);
    if (Option.isNone(project)) return;
    const state = projectThreadAwarenessV2({
      environmentId: yield* environment.getEnvironmentId,
      project: project.value,
      thread: threadShell,
    });
    const identity = notificationIdentity(state, threadShell);
    const lastStates = yield* Ref.get(lastStateByThread);
    const previous = lastStates.get(threadId);
    yield* Ref.update(lastStateByThread, (current) => new Map(current).set(threadId, identity));
    if (previous === identity || !shouldNotify(state)) return;
    // No history yet (fresh process): only terminal work finished by this
    // process may alert, so replayed or historical threads stay quiet.
    if (
      previous === undefined &&
      (state.phase === "completed" || state.phase === "failed") &&
      !terminalWorkSinceStart(threadShell, startedAt)
    ) {
      return;
    }

    const latest = threadShell.latestVisibleMessage;
    const alert = alertForState(state, latest?.role === "assistant" ? latest.text : null);
    if (alert === null) return;
    const deliverToDevices = Effect.gen(function* () {
      // Read last: states are tracked with no phone registered, so one that registers later
      // is not alerted about what happened before it did.
      const devices = yield* listDevices({});
      yield* Effect.forEach(devices, (device) => deliver(device, alert), { discard: true });
    });
    if (state.phase !== "completed") return yield* deliverToDevices;
    // An agent that settles its own thread, as a scheduled check that found nothing does,
    // settles it just after the run ends. A run that leaves its thread settled is not worth an
    // alert. Forked so other threads' alerts do not wait out the grace period.
    yield* Effect.sleep(SETTLE_GRACE).pipe(
      Effect.andThen(threads.getThreadShell(threadId)),
      Effect.flatMap((latestShell) =>
        latestShell?.settledOverride === "settled" ? Effect.void : deliverToDevices,
      ),
      Effect.catchCause((cause) =>
        Effect.logWarning("self-hosted push delivery failed", { cause }),
      ),
      Effect.forkIn(scope),
    );
  });

  const sendTest: SelfHostedPushNotifications["Service"]["sendTest"] = Effect.fn(
    "SelfHostedPushNotifications.sendTest",
  )(
    function* (deviceId) {
      const devices = yield* listDevices({});
      const device = devices.find((candidate) => candidate.deviceId === deviceId);
      if (device === undefined) return "not_registered";
      const now = yield* DateTime.now;
      const result = yield* deliver(device, testAlert(now.epochMilliseconds));
      return result === "unregistered" ? "not_registered" : result;
    },
    Effect.catchCause((cause) =>
      Effect.logWarning("self-hosted push test failed", { cause }).pipe(
        Effect.as("failed" as const),
      ),
    ),
  );

  const sendDueReminders: SelfHostedPushNotifications["Service"]["sendDueReminders"] = Effect.fn(
    "SelfHostedPushNotifications.sendDueReminders",
  )(
    function* () {
      const devices = (yield* listDevices({})).filter(
        (device) => device.remindAfterMinutes !== null,
      );
      if (devices.length === 0) return;

      const now = (yield* DateTime.now).epochMilliseconds;
      const environmentId = yield* environment.getEnvironmentId;
      const snapshot = yield* threads.getAgentAwarenessSnapshot();
      const waiting = snapshot.threads.flatMap((thread): ReadonlyArray<WaitingThread> => {
        const snoozed =
          thread.snoozedUntil != null && DateTime.toEpochMillis(thread.snoozedUntil) > now;
        if (thread.archivedAt !== null || thread.settledOverride === "settled" || snoozed) {
          return [];
        }
        // Reminders name threads only, so the project title is never read.
        const state = projectThreadAwarenessV2({ environmentId, project: { title: "" }, thread });
        if (!shouldNotify(state)) return [];
        return [
          {
            threadId: thread.id,
            identity: reminderIdentity(state),
            title: state.threadTitle,
            deepLink: state.deepLink,
            waitingSinceMs: waitingSince(thread, state),
          },
        ];
      });
      if (waiting.length === 0) return;

      yield* Effect.forEach(
        devices,
        Effect.fnUntraced(function* (device) {
          const reminded = yield* listReminded({ deviceId: device.deviceId });
          const due = dueReminders({
            waiting,
            remindAfterMinutes: device.remindAfterMinutes ?? 0,
            reminded: new Map(reminded.map((row) => [row.threadId, row.identity])),
            nowMs: now,
          });
          const alert = reminderAlert(due, now);
          if (alert === null) return;
          // Without a key nothing reached the phone, so these stay due.
          if ((yield* deliver(device, alert)) !== "sent") return;
          yield* Effect.forEach(
            due,
            (thread) =>
              markReminded({
                deviceId: device.deviceId,
                threadId: thread.threadId,
                identity: thread.identity,
              }),
            { discard: true },
          );
        }),
        { discard: true },
      );
    },
    Effect.catchCause((cause) => Effect.logWarning("self-hosted push reminders failed", { cause })),
  );

  // What every listed thread looks like now, so a thread that was already waiting when the
  // server started does not alert again on its next unrelated event.
  const seedBaseline = Effect.fn("SelfHostedPushNotifications.seedBaseline")(
    function* () {
      const environmentId = yield* environment.getEnvironmentId;
      const snapshot = yield* threads.getAgentAwarenessSnapshot();
      yield* Ref.update(lastStateByThread, (current) => {
        const next = new Map(current);
        for (const thread of snapshot.threads) {
          // An event handled while this ran is newer than the snapshot.
          if (next.has(thread.id)) continue;
          const state = projectThreadAwarenessV2({ environmentId, project: { title: "" }, thread });
          next.set(thread.id, notificationIdentity(state, thread));
        }
        return next;
      });
    },
    Effect.catchCause((cause) => Effect.logWarning("self-hosted push baseline failed", { cause })),
  );

  const publishThread: SelfHostedPushNotifications["Service"]["publishThread"] = (threadId) =>
    publishThreadUnsafe(threadId).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("self-hosted push delivery failed", { cause }),
      ),
    );
  const worker = yield* makeDrainableWorker(publishThread);

  const start: SelfHostedPushNotifications["Service"]["start"] = Effect.fn(
    "SelfHostedPushNotifications.start",
  )(function* () {
    const isForegroundItem = makeForegroundWorkTracker();
    yield* forkParked(
      Stream.runForEach(threads.streamDomainEvents, (event) =>
        shouldPublishAgentAwarenessEvent(event, isForegroundItem(event))
          ? worker.enqueue(event.threadId)
          : Effect.void,
      ),
    );
    yield* forkParked(seedBaseline());
    yield* forkParked(
      checkWeekly().pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Codex weekly limit check failed", { cause }),
        ),
        Effect.repeat(Schedule.spaced("5 minutes")),
      ),
    );
    yield* forkParked(
      sendDueReminders().pipe(Effect.repeat(Schedule.spaced(REMINDER_CHECK_INTERVAL))),
    );
  });

  const service = SelfHostedPushNotifications.of({
    register,
    unregister,
    publishThread,
    sendTest,
    sendDueReminders,
    start,
  });
  yield* service.start();
  return service;
});

export const layer = Layer.effect(SelfHostedPushNotifications, make);
