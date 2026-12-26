import { makeThreadShellFixture } from "../test-fixtures";
import {
  BearerConnectionTarget,
  type EnvironmentPresentation,
} from "@t3tools/client-runtime/connection";
import type { EnvironmentPresentationWithProviders } from "@t3tools/client-runtime/state/presentation";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { type ResourceStatsSample } from "@t3tools/contracts/resourceStats";
import { type HostResourcesSnapshot } from "@t3tools/contracts/resourceTelemetry";
import { type ServerConfig, type ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";

import {
  ANDROID_WIDGET_LIMITS_MAX_AGE_MS,
  buildAndroidWidgetDashboard,
  buildHostAttentionItems,
  buildHostDisks,
  buildHostLimits,
  buildHostMetrics,
  dashboardKindsKey,
  formatDiskFreeBytes,
  formatHostDiskId,
  parseDashboardKinds,
  type HostMonitorReading,
} from "./androidWidgetDashboard";

const CHECKED_AT = "2026-09-05T12:00:00.000Z";
const NOW_MS = Date.parse("2026-09-05T12:05:00.000Z");
const ENV_A = EnvironmentId.make("env-a");
const ENV_B = EnvironmentId.make("env-b");
const PROJECT_1 = ProjectId.make("proj-1");

function makeProvider(overrides: Partial<ServerProvider> = {}): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make("codex"),
    driver: ProviderDriverKind.make("codex"),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: CHECKED_AT,
    models: [],
    slashCommands: [],
    skills: [],
    ...overrides,
  };
}

function makePresentation(input: {
  readonly id: EnvironmentId;
  readonly label: string;
  readonly online?: boolean;
  readonly enabled?: boolean;
  readonly providers?: ReadonlyArray<ServerProvider>;
}): EnvironmentPresentationWithProviders {
  return {
    entry: {
      enabled: input.enabled ?? true,
      target: new BearerConnectionTarget({
        connectionId: input.id,
        environmentId: input.id,
        label: input.label,
      }),
    } as EnvironmentPresentationWithProviders["entry"],
    connection: {
      phase: input.online === false ? "offline" : "connected",
      error: null,
      traceId: null,
    },
    refusedRouteIds: [],
    serverConfig: {
      environment: { label: input.label },
      providers: input.providers ?? [],
    } as unknown as ServerConfig,
  };
}

function makeThread(
  overrides: Partial<EnvironmentThreadShell> & { readonly id: ThreadId },
): EnvironmentThreadShell {
  return makeThreadShellFixture({
    environmentId: ENV_A,
    projectId: PROJECT_1,
    title: "Thread",
    ...overrides,
  });
}

describe("androidWidgetDashboard", () => {
  it("parses and canonicalizes installed dashboard widget kinds", () => {
    const parsed = parseDashboardKinds(["monitor", "unknown", "limits", "monitor", 42]);
    expect([...parsed]).toEqual(["monitor", "limits"]);
    expect(dashboardKindsKey(parsed)).toBe("limits,monitor");
    expect(parseDashboardKinds(null).size).toBe(0);
  });

  it("pools all actual reported windows incl Gemini and Fable while omitting absent Codex session", () => {
    const codexWeeklyOnly = makeProvider({
      instanceId: ProviderInstanceId.make("codex"),
      driver: ProviderDriverKind.make("codex"),
      usageLimits: {
        checkedAt: CHECKED_AT,
        windows: [
          {
            id: "secondary",
            kind: "weekly",
            label: "Weekly",
            usedPercent: 35,
            resetsAt: "2026-09-09T12:00:00.000Z",
            windowDurationMins: 7 * 24 * 60,
          },
        ],
      },
    });
    const claudeWithFable = makeProvider({
      instanceId: ProviderInstanceId.make("claude"),
      driver: ProviderDriverKind.make("claudeAgent"),
      usageLimits: {
        checkedAt: CHECKED_AT,
        windows: [
          {
            id: "five_hour",
            kind: "session",
            label: "Session",
            usedPercent: 20,
            resetsAt: "2026-09-05T15:00:00.000Z",
            windowDurationMins: 5 * 60,
          },
          {
            id: "seven_day",
            kind: "weekly",
            label: "Weekly",
            usedPercent: 40,
            resetsAt: "2026-09-09T12:00:00.000Z",
            windowDurationMins: 7 * 24 * 60,
          },
          {
            id: "seven_day_fable",
            kind: "weekly",
            label: "Weekly · Fable",
            usedPercent: 70,
            resetsAt: "2026-09-09T12:00:00.000Z",
            windowDurationMins: 7 * 24 * 60,
          },
        ],
      },
    });
    const antigravityGemini = makeProvider({
      instanceId: ProviderInstanceId.make("antigravity"),
      driver: ProviderDriverKind.make("antigravity"),
      usageLimits: {
        checkedAt: CHECKED_AT,
        windows: [
          {
            id: "gemini-5h",
            kind: "session",
            label: "Gemini Models · 5-hour",
            usedPercent: 15,
            resetsAt: "2026-09-05T16:00:00.000Z",
            windowDurationMins: 5 * 60,
          },
          {
            id: "3p-weekly",
            kind: "weekly",
            label: "Claude / GPT · Weekly",
            usedPercent: 50,
          },
        ],
      },
    });

    const { limits } = buildHostLimits({
      environmentId: ENV_A,
      presentation: makePresentation({
        id: ENV_A,
        label: "Workstation",
        providers: [codexWeeklyOnly, claudeWithFable, antigravityGemini],
      }),
      nowMs: NOW_MS,
    });

    expect(limits.map((entry) => [entry.provider, entry.label, entry.remaining])).toEqual([
      ["Codex", "Weekly", 65],
      ["Claude", "Session", 80],
      ["Claude", "Weekly", 60],
      ["Claude", "Weekly · Fable", 30],
      ["Antigravity", "Gemini Models · 5-hour", 85],
      ["Antigravity", "Claude / GPT · Weekly", 50],
    ]);
    expect(limits.find((entry) => entry.provider === "Codex" && entry.label === "Session")).toBe(
      undefined,
    );
    expect(limits[0]?.resetAt).toBe(Date.parse("2026-09-09T12:00:00.000Z"));
    expect(limits[5]?.resetAt).toBeNull();
    expect(limits[5]?.pace).toBeNull();
  });

  it("drops stale limits past max age or past their reset timestamp", () => {
    const provider = makeProvider({
      driver: ProviderDriverKind.make("claudeAgent"),
      usageLimits: {
        checkedAt: CHECKED_AT,
        windows: [
          {
            id: "five_hour",
            kind: "session",
            label: "Session",
            usedPercent: 80,
            resetsAt: "2026-09-05T12:04:00.000Z",
            windowDurationMins: 5 * 60,
          },
          {
            id: "seven_day",
            kind: "weekly",
            label: "Weekly",
            usedPercent: 25,
            resetsAt: "2026-09-09T12:00:00.000Z",
            windowDurationMins: 7 * 24 * 60,
          },
        ],
      },
    });
    const presentation = makePresentation({
      id: ENV_A,
      label: "Host",
      providers: [provider],
    });

    const partial = buildHostLimits({ environmentId: ENV_A, presentation, nowMs: NOW_MS });
    expect(partial.limits.map((entry) => entry.label)).toEqual(["Weekly"]);

    const expired = buildHostLimits({
      environmentId: ENV_A,
      presentation,
      nowMs: Date.parse(CHECKED_AT) + ANDROID_WIDGET_LIMITS_MAX_AGE_MS,
    });
    expect(expired.limits).toEqual([]);
  });

  it("categorizes approval, question, ballot, failure, and done attention items in priority order", () => {
    const tApproval = makeThread({
      id: ThreadId.make("t-approval"),
      title: "Approve push",
      hasPendingApprovals: true,
      pendingUserInputAt: "2026-09-05T12:01:00.000Z",
    });
    const tQuestion = makeThread({
      id: ThreadId.make("t-question"),
      title: "Clarify scope",
      hasPendingUserInput: true,
      pendingUserInputAt: "2026-09-05T12:02:00.000Z",
    });
    const tBallot = makeThread({
      id: ThreadId.make("t-ballot"),
      title: "Pick UI options",
      updatedAt: "2026-09-05T12:03:00.000Z",
      lastVisitedAt: "2026-09-05T12:04:00.000Z",
    });
    const tFailure = makeThread({
      id: ThreadId.make("t-failure"),
      title: "Build broke",
      runtime: {
        status: "failed",
        activeRunId: null,
        providerInstanceId: ProviderInstanceId.make("codex"),
        providerName: "Codex",
        lastError: "boom",
        updatedAt: "2026-09-05T12:02:00.000Z",
      },
      latestRun: {
        runId: RunId.make("run-1"),
        status: "failed",
        requestedAt: "2026-09-05T12:00:00.000Z",
        startedAt: "2026-09-05T12:00:00.000Z",
        completedAt: "2026-09-05T12:02:30.000Z",
        assistantMessageId: null,
      },
      lastVisitedAt: "2026-09-05T12:01:00.000Z",
    });
    const tDone = makeThread({
      id: ThreadId.make("t-done"),
      title: "Finished PR",
      latestRun: {
        runId: RunId.make("run-2"),
        status: "completed",
        requestedAt: "2026-09-05T12:00:00.000Z",
        startedAt: "2026-09-05T12:00:00.000Z",
        completedAt: "2026-09-05T12:03:30.000Z",
        assistantMessageId: null,
      },
      lastVisitedAt: "2026-09-05T12:01:00.000Z",
    });

    const items = buildHostAttentionItems({
      environmentId: ENV_A,
      threads: [tDone, tFailure, tBallot, tQuestion, tApproval],
      projectTitleByKey: new Map([[`${ENV_A}:${PROJECT_1}`, "Promptician"]]),
      unfinishedBallotsByThreadKey: new Map([
        [`${ENV_A}:t-ballot`, [{ attachmentId: "att-1", title: "Options" }]],
      ]),
      nowMs: NOW_MS,
      threadUrl: (envId, threadId) => `t3code://threads/${envId}/${threadId}`,
    });

    expect(items.map((item) => [item.kind, item.title, item.project, item.url])).toEqual([
      ["approval", "Approve push", "Promptician", "t3code://threads/env-a/t-approval"],
      ["question", "Clarify scope", "Promptician", "t3code://threads/env-a/t-question"],
      ["ballot", "Pick UI options", "Promptician", "t3code://threads/env-a/t-ballot"],
      ["failure", "Build broke", "Promptician", "t3code://threads/env-a/t-failure"],
      ["done", "Finished PR", "Promptician", "t3code://threads/env-a/t-done"],
    ]);
  });

  it("formats metrics and disks for online hosts and clears them when offline", () => {
    const sample: ResourceStatsSample = {
      sampledAt: NOW_MS,
      cpuPercent: 42.6,
      memoryUsedBytes: 16 * 1024 ** 3,
      memoryTotalBytes: 32 * 1024 ** 3,
      gpu: {
        utilizationPercent: 77.2,
        memoryUsedBytes: 6 * 1024 ** 3,
        memoryTotalBytes: 24 * 1024 ** 3,
      },
    };
    const hostResources: HostResourcesSnapshot = {
      sampledAt: NOW_MS,
      cpuUtilization: 0.4,
      cpuCount: 16,
      availableMemoryBytes: 16 * 1024 ** 3,
      totalMemoryBytes: 32 * 1024 ** 3,
      disks: [
        {
          mount: "C:\\",
          label: "Windows",
          freeBytes: 142 * 1024 ** 3,
          totalBytes: 1000 * 1024 ** 3,
          isT3Storage: true,
        },
        {
          mount: "/Volumes/Samsung T7",
          label: "Samsung T7",
          freeBytes: Math.round(1.4 * 1024 ** 4),
          totalBytes: 2 * 1024 ** 4,
        },
      ],
    };
    const reading: HostMonitorReading = { resourceStatsSamples: [sample], hostResources };

    expect(buildHostMetrics({ online: true, reading })).toEqual({
      cpu: 43,
      ram: 50,
      gpu: 77,
      vram: 25,
    });
    expect(buildHostMetrics({ online: false, reading })).toEqual({
      cpu: null,
      ram: null,
      gpu: null,
      vram: null,
    });

    expect(buildHostDisks({ online: true, hostResources })).toEqual([
      { id: "C:", free: "142 GB" },
      { id: "Samsung T7", free: "1.4 TB" },
    ]);
    expect(buildHostDisks({ online: false, hostResources })).toEqual([]);
    expect(formatHostDiskId({ mount: "d:\\" })).toBe("D:");
    expect(formatDiskFreeBytes(8.5 * 1024 ** 3)).toBe("8.5 GB");
  });

  it("limits assembled payload sections to installed widget kinds and excludes disabled hosts", () => {
    const presA = makePresentation({ id: ENV_A, label: "Desktop", online: true });
    const presB = makePresentation({ id: ENV_B, label: "Disabled", enabled: false });
    const presentations = new Map<EnvironmentId, EnvironmentPresentation>([
      [ENV_A, presA],
      [ENV_B, presB],
    ]);

    const payload = buildAndroidWidgetDashboard({
      light: true,
      kinds: new Set(["monitor"]),
      presentations,
      presentationsWithProviders: new Map([[ENV_A, presA]]),
      threads: [],
      projects: [],
      unfinishedBallotsByThreadKey: new Map(),
      monitorByEnvironmentId: new Map(),
      nowMs: NOW_MS,
      threadUrl: (envId, threadId) => `t3code://threads/${envId}/${threadId}`,
    });

    expect(payload).toEqual({
      light: true,
      hosts: [
        {
          id: "env-a",
          name: "Desktop",
          online: true,
          limits: [],
          items: [],
          metrics: { cpu: null, ram: null, gpu: null, vram: null },
          disks: [],
        },
      ],
    });
  });
});
