import type { EnvironmentPresentation } from "@t3tools/client-runtime/connection";
import { dashboardAccounts } from "./dashboardAccounts";
import { providerClients } from "@t3tools/client-runtime/provider-clients";
import type { EnvironmentPresentationWithProviders } from "@t3tools/client-runtime/state/presentation";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import {
  listThreadsNeedingYou,
  resolveNeedsYouKind,
  type NeedsYouKind,
} from "@t3tools/client-runtime/state/thread-needs-you";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { type EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import { type ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { type ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { type ResourceStatsSample } from "@t3tools/contracts/resourceStats";
import {
  type HostDiskSnapshot,
  type HostResourcesSnapshot,
} from "@t3tools/contracts/resourceTelemetry";
import { ballotDisplayTitle, type UnfinishedBallot } from "@t3tools/shared/htmlRender";
import {
  collectHttpQuotaSources,
  collectLimitAccounts,
  collectLimitPools,
  cursorUsageWindowDetails,
  displayLimitWindows,
  remainingPercent,
  type LimitAccount,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";

export type AndroidDashboardKind = "limits" | "attention" | "monitor";

export type AndroidWidgetAttentionKind = "approval" | "question" | "ballot" | "failure" | "done";

export interface AndroidWidgetLimit {
  readonly id: string;
  readonly provider: string;
  readonly label: string;
  readonly remaining: number;
  readonly expiresAt: number;
  readonly resetAt: number | null;
  readonly pace: number | null;
}

export interface AndroidWidgetAttentionItem {
  readonly id: string;
  readonly kind: AndroidWidgetAttentionKind;
  readonly title: string;
  readonly project: string;
  readonly url: string;
  readonly at: number;
}

export interface AndroidWidgetMetrics {
  readonly cpu: number | null;
  readonly ram: number | null;
  readonly gpu: number | null;
  readonly vram: number | null;
}

export interface AndroidWidgetDisk {
  readonly id: string;
  readonly free: string;
}

export interface AndroidWidgetHost {
  readonly id: string;
  readonly name: string;
  readonly online: boolean;
  readonly limits: ReadonlyArray<AndroidWidgetLimit>;
  readonly items: ReadonlyArray<AndroidWidgetAttentionItem>;
  readonly metrics: AndroidWidgetMetrics;
  readonly disks: ReadonlyArray<AndroidWidgetDisk>;
}

export interface AndroidWidgetDashboardPayload {
  readonly light: boolean;
  readonly hosts: ReadonlyArray<AndroidWidgetHost>;
}

export interface HostMonitorReading {
  readonly resourceStatsSamples: ReadonlyArray<ResourceStatsSample> | null;
  readonly hostResources: HostResourcesSnapshot | null;
}

export const ANDROID_WIDGET_LIMITS_MAX_AGE_MS = 15 * 60_000;

export const EMPTY_ANDROID_WIDGET_METRICS: AndroidWidgetMetrics = Object.freeze({
  cpu: null,
  ram: null,
  gpu: null,
  vram: null,
});

const CANONICAL_DASHBOARD_KINDS: ReadonlyArray<AndroidDashboardKind> = [
  "limits",
  "attention",
  "monitor",
];

const DRIVER_ORDER: ReadonlyArray<string> = [
  "codex",
  "claudeAgent",
  "antigravity",
  "cursor",
  "grok",
  "opencode",
  "pi",
  "muse",
  "kiro",
];

const ATTENTION_KIND_RANK: Readonly<Record<AndroidWidgetAttentionKind, number>> = {
  approval: 0,
  question: 1,
  ballot: 2,
  failure: 3,
  done: 4,
};

const WINDOWS_DRIVE_ROOT = /^([A-Za-z]):\\?$/;
const BYTE_UNITS = ["KB", "MB", "GB", "TB"] as const;

export function parseDashboardKinds(raw: unknown): ReadonlySet<AndroidDashboardKind> {
  const kinds = new Set<AndroidDashboardKind>();
  if (!Array.isArray(raw)) return kinds;
  for (const entry of raw) {
    if (entry === "limits" || entry === "attention" || entry === "monitor") {
      kinds.add(entry);
    }
  }
  return kinds;
}

export function dashboardKindsKey(kinds: ReadonlySet<AndroidDashboardKind>): string {
  return CANONICAL_DASHBOARD_KINDS.filter((kind) => kinds.has(kind)).join(",");
}

function clampPercentInt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function parseEpochMs(value: string | null | undefined): number | null {
  if (value == null) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function minDeadline(current: number | null, candidate: number): number {
  return current === null || candidate < current ? candidate : current;
}

function driverRank(driver: ProviderDriverKind): number {
  const index = DRIVER_ORDER.indexOf(String(driver));
  return index < 0 ? DRIVER_ORDER.length : index;
}

function providerDisplayName(driver: ProviderDriverKind): string {
  return providerClients.get(driver)?.label ?? PROVIDER_DISPLAY_NAMES[driver] ?? String(driver);
}

export function formatDiskFreeBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (Math.round(safe) < 1_024) return `${Math.round(safe)} B`;
  let value = safe / 1_024;
  let unitIndex = 0;
  while (unitIndex < BYTE_UNITS.length - 1) {
    const rounded = value < 10 ? Number(value.toFixed(1)) : Math.round(value);
    if (rounded < 1_024) break;
    value /= 1_024;
    unitIndex += 1;
  }
  const formatted = value < 10 ? value.toFixed(1) : String(Math.round(value));
  return `${formatted} ${BYTE_UNITS[unitIndex] ?? "TB"}`;
}

export function formatHostDiskId(disk: Pick<HostDiskSnapshot, "mount" | "label">): string {
  const driveMatch = WINDOWS_DRIVE_ROOT.exec(disk.mount);
  if (driveMatch?.[1]) {
    return `${driveMatch[1].toUpperCase()}:`;
  }
  const label = disk.label?.trim();
  return label && label.length > 0 ? label : disk.mount;
}

function filterFreshWindows(
  windows: ReadonlyArray<ServerProviderUsageWindow>,
  checkedAtMs: number,
  nowMs: number,
): {
  readonly windows: ReadonlyArray<ServerProviderUsageWindow>;
  readonly nextExpiryAt: number | null;
} {
  const accountExpiry = checkedAtMs + ANDROID_WIDGET_LIMITS_MAX_AGE_MS;
  if (accountExpiry <= nowMs) return { windows: [], nextExpiryAt: null };
  const fresh: ServerProviderUsageWindow[] = [];
  let nextExpiryAt: number | null = null;
  for (const window of windows) {
    const resetsAtMs = parseEpochMs(window.resetsAt);
    const hasUpcomingReset = resetsAtMs !== null && resetsAtMs > checkedAtMs;
    if (hasUpcomingReset && resetsAtMs <= nowMs) continue;
    fresh.push(window);
    nextExpiryAt = minDeadline(
      nextExpiryAt,
      hasUpcomingReset ? Math.min(accountExpiry, resetsAtMs) : accountExpiry,
    );
  }
  return { windows: fresh, nextExpiryAt };
}

export function buildHostLimits(input: {
  readonly environmentId: EnvironmentId;
  readonly presentation: EnvironmentPresentationWithProviders | undefined;
  readonly nowMs: number;
}): {
  readonly limits: ReadonlyArray<AndroidWidgetLimit>;
  readonly nextExpiryAt: number | null;
} {
  const { environmentId, presentation, nowMs } = input;
  if (!presentation?.serverConfig) {
    return { limits: [], nextExpiryAt: null };
  }
  const singleHost: LimitPresentations = new Map([[environmentId, presentation]]);
  const accounts = dashboardAccounts(collectLimitAccounts(singleHost));
  const freshAccounts: LimitAccount[] = [];
  let nextExpiryAt: number | null = null;

  for (const account of accounts) {
    const checkedAtMs = parseEpochMs(account.limits.checkedAt);
    if (checkedAtMs === null) continue;
    const filtered = filterFreshWindows(account.limits.windows, checkedAtMs, nowMs);
    if (filtered.windows.length === 0) continue;
    if (filtered.nextExpiryAt !== null) {
      nextExpiryAt = minDeadline(nextExpiryAt, filtered.nextExpiryAt);
    }
    freshAccounts.push({
      ...account,
      limits: {
        ...account.limits,
        windows: filtered.windows,
      },
    });
  }

  const pools = [...collectLimitPools(freshAccounts, nowMs)].sort(
    (left, right) =>
      driverRank(left.driver) - driverRank(right.driver) ||
      String(left.driver).localeCompare(String(right.driver)),
  );

  const limits: AndroidWidgetLimit[] = [];
  for (const pool of pools) {
    const provider = providerDisplayName(pool.driver);
    for (const window of displayLimitWindows(pool)) {
      const cursorDetails =
        pool.driver === "cursor" ? cursorUsageWindowDetails(window.id, pool) : undefined;
      const label = cursorDetails?.label ?? window.label;
      const nextReset = window.resets.find((reset) => {
        const checkedAtMs = parseEpochMs(reset.member.account.limits.checkedAt);
        return reset.at > nowMs && (checkedAtMs === null || reset.at > checkedAtMs);
      });
      limits.push({
        id: `${pool.driver}:${window.kind}:${window.id}`,
        provider,
        label,
        remaining: clampPercentInt(window.remainingPercent),
        expiresAt: Math.min(
          ...window.members.map(
            ({ account }) =>
              Date.parse(account.limits.checkedAt) + ANDROID_WIDGET_LIMITS_MAX_AGE_MS,
          ),
        ),
        resetAt: nextReset ? nextReset.at : null,
        pace:
          window.paceRemainingPercent === null
            ? null
            : clampPercentInt(window.paceRemainingPercent),
      });
    }
  }

  for (const source of collectHttpQuotaSources(singleHost)) {
    const checkedAtMs = parseEpochMs(source.checkedAt);
    if (checkedAtMs === null) continue;
    const sourceExpiry = checkedAtMs + ANDROID_WIDGET_LIMITS_MAX_AGE_MS;
    if (sourceExpiry <= nowMs) continue;
    for (const account of source.quotaAccounts ?? []) {
      for (const window of account.windows) {
        const resetsAtMs = parseEpochMs(window.resetsAt);
        const hasUpcomingReset = resetsAtMs !== null && resetsAtMs > checkedAtMs;
        if (hasUpcomingReset && resetsAtMs <= nowMs) continue;
        nextExpiryAt = minDeadline(
          nextExpiryAt,
          hasUpcomingReset ? Math.min(sourceExpiry, resetsAtMs) : sourceExpiry,
        );
        limits.push({
          id: `http:${source.id}:${account.id}:${window.id}`,
          provider: account.label,
          label: window.label,
          remaining: clampPercentInt(remainingPercent(window)),
          expiresAt: sourceExpiry,
          resetAt: hasUpcomingReset ? resetsAtMs : null,
          pace: null,
        });
      }
    }
  }

  return { limits, nextExpiryAt };
}

export function nextLimitsExpiryAfter(
  presentations: ReadonlyMap<EnvironmentId, EnvironmentPresentationWithProviders>,
  nowMs: number,
): number | null {
  let next: number | null = null;
  for (const [environmentId, presentation] of presentations) {
    const { nextExpiryAt } = buildHostLimits({ environmentId, presentation, nowMs });
    if (nextExpiryAt !== null && nextExpiryAt > nowMs) {
      next = minDeadline(next, nextExpiryAt);
    }
  }
  return next;
}

function mapNeedsYouKind(kind: NeedsYouKind): Exclude<AndroidWidgetAttentionKind, "ballot"> {
  switch (kind) {
    case "approval":
    case "request":
      return "approval";
    case "input":
      return "question";
    case "failed":
    case "limited":
      return "failure";
    case "done":
      return "done";
  }
}

function isEligibleAttentionThread(
  thread: EnvironmentThreadShell,
  input: {
    readonly nowIso: string;
    readonly settlementEnvironmentIds?: ReadonlySet<string>;
    readonly snoozeEnvironmentIds?: ReadonlySet<string>;
  },
): boolean {
  if (thread.archivedAt !== null || !isListedThreadLineage(thread.lineage)) return false;
  if (
    (input.settlementEnvironmentIds?.has(thread.environmentId) ?? true) &&
    thread.settledOverride === "settled"
  ) {
    return false;
  }
  if (
    (input.snoozeEnvironmentIds?.has(thread.environmentId) ?? true) &&
    effectiveSnoozed(thread, { now: input.nowIso })
  ) {
    return false;
  }
  return true;
}

export function buildHostAttentionItems(input: {
  readonly environmentId: EnvironmentId;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly projectTitleByKey: ReadonlyMap<string, string>;
  readonly unfinishedBallotsByThreadKey: ReadonlyMap<string, ReadonlyArray<UnfinishedBallot>>;
  readonly nowMs: number;
  readonly settlementEnvironmentIds?: ReadonlySet<string>;
  readonly snoozeEnvironmentIds?: ReadonlySet<string>;
  readonly threadUrl: (environmentId: EnvironmentId, threadId: ThreadId) => string;
}): ReadonlyArray<AndroidWidgetAttentionItem> {
  const nowIso = new Date(input.nowMs).toISOString();
  const hostThreads = filterVisibleThreadListThreads(
    input.threads.filter((thread) => thread.environmentId === input.environmentId),
  );
  const needsYouEntries = listThreadsNeedingYou({
    threads: hostThreads,
    now: nowIso,
    kindOf: resolveNeedsYouKind,
    ...(input.settlementEnvironmentIds !== undefined
      ? { settlementEnvironmentIds: input.settlementEnvironmentIds }
      : {}),
    ...(input.snoozeEnvironmentIds !== undefined
      ? { snoozeEnvironmentIds: input.snoozeEnvironmentIds }
      : {}),
  });
  const needsYouByKey = new Map(
    needsYouEntries.map((entry) => [`${entry.thread.environmentId}:${entry.thread.id}`, entry]),
  );

  const items: AndroidWidgetAttentionItem[] = [];
  for (const thread of hostThreads) {
    if (!isEligibleAttentionThread(thread, { ...input, nowIso })) continue;
    const key = `${thread.environmentId}:${thread.id}`;
    const needsYou = needsYouByKey.get(key);
    const ballots = input.unfinishedBallotsByThreadKey.get(key);
    const hasBallot = ballots !== undefined && ballots.length > 0;
    const mappedNeedsYou = needsYou ? mapNeedsYouKind(needsYou.kind) : null;

    let kind: AndroidWidgetAttentionKind | null = null;
    if (mappedNeedsYou === "approval" || mappedNeedsYou === "question") {
      kind = mappedNeedsYou;
    } else if (hasBallot) {
      kind = "ballot";
    } else if (mappedNeedsYou !== null) {
      kind = mappedNeedsYou;
    }
    if (kind === null) continue;

    const at =
      needsYou && needsYou.sinceMs > 0
        ? Math.round(needsYou.sinceMs)
        : (parseEpochMs(thread.latestRun?.completedAt) ?? parseEpochMs(thread.updatedAt) ?? 0);
    const ballotTitle = ballots?.[0] ? ballotDisplayTitle(ballots[0].title) : "";
    const title = thread.title.trim() || (kind === "ballot" ? ballotTitle : "") || "Thread";
    const project =
      input.projectTitleByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? "";

    items.push({
      id: key,
      kind,
      title,
      project,
      url: input.threadUrl(thread.environmentId, thread.id),
      at,
    });
  }

  return items.sort(
    (left, right) =>
      ATTENTION_KIND_RANK[left.kind] - ATTENTION_KIND_RANK[right.kind] ||
      left.at - right.at ||
      left.id.localeCompare(right.id),
  );
}

export function buildHostMetrics(input: {
  readonly online: boolean;
  readonly reading: HostMonitorReading | undefined;
}): AndroidWidgetMetrics {
  if (!input.online || input.reading === undefined) return EMPTY_ANDROID_WIDGET_METRICS;
  const latestSample = input.reading.resourceStatsSamples?.at(-1);
  if (latestSample !== undefined) {
    return {
      cpu: clampPercentInt(latestSample.cpuPercent),
      ram:
        latestSample.memoryTotalBytes > 0
          ? clampPercentInt((latestSample.memoryUsedBytes / latestSample.memoryTotalBytes) * 100)
          : null,
      gpu: latestSample.gpu !== null ? clampPercentInt(latestSample.gpu.utilizationPercent) : null,
      vram:
        latestSample.gpu !== null && latestSample.gpu.memoryTotalBytes > 0
          ? clampPercentInt(
              (latestSample.gpu.memoryUsedBytes / latestSample.gpu.memoryTotalBytes) * 100,
            )
          : null,
    };
  }
  const resources = input.reading.hostResources;
  if (resources !== null) {
    const usedMemoryBytes = Math.max(
      0,
      resources.totalMemoryBytes - resources.availableMemoryBytes,
    );
    return {
      cpu:
        resources.cpuUtilization === null ? null : clampPercentInt(resources.cpuUtilization * 100),
      ram:
        resources.totalMemoryBytes > 0
          ? clampPercentInt((usedMemoryBytes / resources.totalMemoryBytes) * 100)
          : null,
      gpu: null,
      vram: null,
    };
  }
  return EMPTY_ANDROID_WIDGET_METRICS;
}

export function buildHostDisks(input: {
  readonly online: boolean;
  readonly hostResources: HostResourcesSnapshot | null | undefined;
}): ReadonlyArray<AndroidWidgetDisk> {
  if (!input.online || input.hostResources == null) return [];
  const reported = input.hostResources.disks;
  if (reported !== undefined && reported.length > 0) {
    const valid = reported.filter((disk) => disk.totalBytes > 0);
    const idCounts = new Map<string, number>();
    for (const disk of valid) {
      const formatted = formatHostDiskId(disk);
      idCounts.set(formatted, (idCounts.get(formatted) ?? 0) + 1);
    }
    return valid.map((disk) => {
      const formatted = formatHostDiskId(disk);
      const freeBytes = Math.min(disk.totalBytes, Math.max(0, disk.freeBytes));
      return {
        id: (idCounts.get(formatted) ?? 0) > 1 ? disk.mount : formatted,
        free: formatDiskFreeBytes(freeBytes),
      };
    });
  }
  if (input.hostResources.diskFreeBytes != null) {
    return [
      {
        id: "Disk",
        free: formatDiskFreeBytes(Math.max(0, input.hostResources.diskFreeBytes)),
      },
    ];
  }
  return [];
}

export function buildAndroidWidgetDashboard(input: {
  readonly light: boolean;
  readonly kinds: ReadonlySet<AndroidDashboardKind>;
  readonly presentations: ReadonlyMap<EnvironmentId, EnvironmentPresentation>;
  readonly presentationsWithProviders: ReadonlyMap<
    EnvironmentId,
    EnvironmentPresentationWithProviders
  >;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly projects: ReadonlyArray<Pick<EnvironmentProject, "environmentId" | "id" | "title">>;
  readonly unfinishedBallotsByThreadKey: ReadonlyMap<string, ReadonlyArray<UnfinishedBallot>>;
  readonly monitorByEnvironmentId: ReadonlyMap<EnvironmentId, HostMonitorReading>;
  readonly settlementEnvironmentIds?: ReadonlySet<string>;
  readonly snoozeEnvironmentIds?: ReadonlySet<string>;
  readonly nowMs: number;
  readonly threadUrl: (environmentId: EnvironmentId, threadId: ThreadId) => string;
}): AndroidWidgetDashboardPayload {
  const includeLimits = input.kinds.has("limits");
  const includeAttention = input.kinds.has("attention");
  const includeMonitor = input.kinds.has("monitor");

  const projectTitleByKey = includeAttention
    ? new Map(
        input.projects.map((project) => [`${project.environmentId}:${project.id}`, project.title]),
      )
    : new Map<string, string>();

  const hosts: AndroidWidgetHost[] = [];
  for (const [environmentId, presentation] of input.presentations) {
    if (!presentation.entry.enabled || presentation.entry.unsupportedReason !== undefined) {
      continue;
    }
    const online = presentation.connection.phase === "connected";
    const name =
      presentation.entry.target.label.trim() ||
      presentation.serverConfig?.environment.label.trim() ||
      String(environmentId);

    const limits = includeLimits
      ? buildHostLimits({
          environmentId,
          presentation: input.presentationsWithProviders.get(environmentId),
          nowMs: input.nowMs,
        }).limits
      : [];

    const items = includeAttention
      ? buildHostAttentionItems({
          environmentId,
          threads: input.threads,
          projectTitleByKey,
          unfinishedBallotsByThreadKey: input.unfinishedBallotsByThreadKey,
          nowMs: input.nowMs,
          ...(input.settlementEnvironmentIds !== undefined
            ? { settlementEnvironmentIds: input.settlementEnvironmentIds }
            : {}),
          ...(input.snoozeEnvironmentIds !== undefined
            ? { snoozeEnvironmentIds: input.snoozeEnvironmentIds }
            : {}),
          threadUrl: input.threadUrl,
        })
      : [];

    const reading = includeMonitor ? input.monitorByEnvironmentId.get(environmentId) : undefined;
    const metrics = includeMonitor
      ? buildHostMetrics({ online, reading })
      : EMPTY_ANDROID_WIDGET_METRICS;
    const disks = includeMonitor
      ? buildHostDisks({ online, hostResources: reading?.hostResources })
      : [];

    hosts.push({
      id: String(environmentId),
      name,
      online,
      limits,
      items,
      metrics,
      disks,
    });
  }

  return {
    light: input.light,
    hosts,
  };
}
