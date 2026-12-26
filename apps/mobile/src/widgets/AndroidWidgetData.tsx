import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentPresentationWithProviders } from "@t3tools/client-runtime/state/presentation";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { environmentIdsKey } from "@t3tools/client-runtime/state/usage";
import { EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type { UnfinishedBallot } from "@t3tools/shared/htmlRender";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as Linking from "expo-linking";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

import { environmentCatalog } from "../connection/catalog";
import { useAppearancePreferences } from "../features/settings/appearance/AppearancePreferencesProvider";
import { subscribeUnfinishedIndex } from "../features/threads/ballotDrafts";
import { nextSnoozeWakeAfter } from "@t3tools/client-runtime/state/thread-list";
import { useNowAfter, useNowMinuteMs } from "../lib/clock";
import { environmentPresentations, threadListEnvironmentsAtom } from "../state/presentation";
import { environmentProjects } from "../state/projects";
import { serverEnvironment } from "../state/server";
import { environmentThreadShells } from "../state/threads";
import {
  buildAndroidWidgetDashboard,
  buildHostLimits,
  dashboardKindsKey,
  nextLimitsExpiryAfter,
  type AndroidDashboardKind,
  type HostMonitorReading,
} from "./androidWidgetDashboard";
import { publishAndroidWidgetDashboard, readInstalledDashboardKinds } from "./androidWidgetNative";

const PUBLISH_COALESCE_MS = 250;

const EMPTY_PRESENTATIONS_WITH_PROVIDERS_ATOM = Atom.make<
  ReadonlyMap<EnvironmentId, EnvironmentPresentationWithProviders>
>(new Map()).pipe(Atom.withLabel("mobile-android-widget:presentations-with-providers:empty"));

const EMPTY_THREADS_ATOM = Atom.make<ReadonlyArray<EnvironmentThreadShell>>([]).pipe(
  Atom.withLabel("mobile-android-widget:threads:empty"),
);

const EMPTY_PROJECTS_ATOM = Atom.make<ReadonlyArray<EnvironmentProject>>([]).pipe(
  Atom.withLabel("mobile-android-widget:projects:empty"),
);

interface AttentionEnvironmentScopes {
  readonly settlementEnvironmentIds: ReadonlySet<EnvironmentId>;
  readonly snoozeEnvironmentIds: ReadonlySet<EnvironmentId>;
}

const EMPTY_ENVIRONMENT_ID_SET: ReadonlySet<EnvironmentId> = new Set();

const EMPTY_ATTENTION_ENVIRONMENT_SCOPES_ATOM: Atom.Atom<AttentionEnvironmentScopes> =
  Atom.make<AttentionEnvironmentScopes>({
    settlementEnvironmentIds: EMPTY_ENVIRONMENT_ID_SET,
    snoozeEnvironmentIds: EMPTY_ENVIRONMENT_ID_SET,
  }).pipe(Atom.withLabel("mobile-android-widget:attention-environment-scopes:empty"));

const attentionEnvironmentScopesAtom: Atom.Atom<AttentionEnvironmentScopes> = Atom.make(
  (get): AttentionEnvironmentScopes => {
    const envs = get(threadListEnvironmentsAtom);
    return {
      settlementEnvironmentIds: envs.settlementEnvironmentIds,
      snoozeEnvironmentIds: envs.snoozeEnvironmentIds,
    };
  },
).pipe(
  Atom.withEquality(
    (left: AttentionEnvironmentScopes, right: AttentionEnvironmentScopes) =>
      left.settlementEnvironmentIds === right.settlementEnvironmentIds &&
      left.snoozeEnvironmentIds === right.snoozeEnvironmentIds,
  ),
  Atom.withLabel("mobile-android-widget:attention-environment-scopes"),
);

const EMPTY_MONITOR_READINGS_ATOM = Atom.make<ReadonlyMap<EnvironmentId, HostMonitorReading>>(
  new Map(),
).pipe(Atom.withLabel("mobile-android-widget:monitor-readings:empty"));

const monitorSnapshotsAtom = Atom.family((idsKey: string) => {
  const environmentIds =
    idsKey === ""
      ? []
      : (JSON.parse(idsKey) as ReadonlyArray<string>).map((id) => EnvironmentId.make(id));
  return Atom.make((get): ReadonlyMap<EnvironmentId, HostMonitorReading> => {
    const next = new Map<EnvironmentId, HostMonitorReading>();
    for (const environmentId of environmentIds) {
      const statsResult = get(serverEnvironment.resourceStats({ environmentId, input: {} }));
      const resourcesResult = get(
        serverEnvironment.liveHostResources({ environmentId, input: {} }),
      );
      next.set(environmentId, {
        resourceStatsSamples: AsyncResult.isSuccess(statsResult) ? statsResult.value : null,
        hostResources: AsyncResult.isSuccess(resourcesResult) ? resourcesResult.value : null,
      });
    }
    return next;
  }).pipe(Atom.withLabel(`mobile-android-widget:monitor:${idsKey}`));
});

function buildThreadDeepLink(environmentId: EnvironmentId, threadId: ThreadId): string {
  return Linking.createURL(
    `threads/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`,
  );
}

function minNullable(left: number | null, right: number | null): number | null {
  if (left === null) return right;
  if (right === null) return left;
  return Math.min(left, right);
}

function AndroidWidgetDashboardPublisher({
  kinds,
  kindsKey,
  appActive,
}: {
  readonly kinds: ReadonlySet<AndroidDashboardKind>;
  readonly kindsKey: string;
  readonly appActive: boolean;
}) {
  const hasLimits = kinds.has("limits");
  const hasAttention = kinds.has("attention");
  const hasMonitor = kinds.has("monitor");

  const { themeAppearance, isReady: appearanceReady } = useAppearancePreferences();
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const presentationsWithProviders = useAtomValue(
    hasLimits
      ? environmentPresentations.presentationsWithProvidersAtom
      : EMPTY_PRESENTATIONS_WITH_PROVIDERS_ATOM,
  );
  const threads = useAtomValue(
    hasAttention ? environmentThreadShells.navigationThreadShellsAtom : EMPTY_THREADS_ATOM,
  );
  const projects = useAtomValue(
    hasAttention ? environmentProjects.projectsAtom : EMPTY_PROJECTS_ATOM,
  );
  const threadListEnvs = useAtomValue(
    hasAttention ? attentionEnvironmentScopesAtom : EMPTY_ATTENTION_ENVIRONMENT_SCOPES_ATOM,
  );

  // Only keep server resourceStats and hostResources streams open while active with a monitor widget.
  const connectedMonitorIds =
    hasMonitor && appActive
      ? [...presentations]
          .filter(
            ([, presentation]) =>
              presentation.entry.enabled &&
              presentation.entry.unsupportedReason === undefined &&
              presentation.connection.phase === "connected",
          )
          .map(([environmentId]) => environmentId)
      : [];
  const connectedMonitorKey = environmentIdsKey(connectedMonitorIds);
  const monitorByEnvironmentId = useAtomValue(
    connectedMonitorKey === ""
      ? EMPTY_MONITOR_READINGS_ATOM
      : monitorSnapshotsAtom(connectedMonitorKey),
  );

  const needsClock = (hasLimits || hasAttention) && appActive;
  const minuteMs = useNowMinuteMs(needsClock);
  const [latestNowMs, setLatestNowMs] = useState(minuteMs);
  const baselineNowMs = Math.max(minuteMs, latestNowMs);
  const nextSnoozeWake =
    hasAttention && appActive ? nextSnoozeWakeAfter(threads, baselineNowMs) : null;
  const nextLimitsExpiry =
    hasLimits && appActive
      ? nextLimitsExpiryAfter(presentationsWithProviders, baselineNowMs)
      : null;
  const afterDeadlineMs = useNowAfter(minNullable(nextSnoozeWake, nextLimitsExpiry));
  const nowMs = Math.max(minuteMs, afterDeadlineMs, latestNowMs);
  if (nowMs !== latestNowMs) setLatestNowMs(nowMs);

  const [ballotsByThreadKey, setBallotsByThreadKey] = useState<
    ReadonlyMap<string, ReadonlyArray<UnfinishedBallot>>
  >(() => new Map());

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- read only persisted unfinished ballots, including those outside recent threads
  useEffect(() => {
    if (!hasAttention) return;
    return subscribeUnfinishedIndex(setBallotsByThreadKey);
  }, [hasAttention]);
  const payload = buildAndroidWidgetDashboard({
    light: themeAppearance === "light",
    kinds,
    presentations,
    presentationsWithProviders,
    threads,
    projects,
    unfinishedBallotsByThreadKey: ballotsByThreadKey,
    monitorByEnvironmentId,
    settlementEnvironmentIds: threadListEnvs.settlementEnvironmentIds,
    snoozeEnvironmentIds: threadListEnvs.snoozeEnvironmentIds,
    nowMs,
    threadUrl: buildThreadDeepLink,
  });
  const json = JSON.stringify(payload);

  const lastPublishedSignatureRef = useRef<string | null>(null);
  const pendingPublishRef = useRef<{ readonly signature: string; readonly json: string } | null>(
    null,
  );
  const publishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPendingPublish = useEffectEvent(() => {
    if (publishTimerRef.current !== null) {
      clearTimeout(publishTimerRef.current);
      publishTimerRef.current = null;
    }
    const pending = pendingPublishRef.current;
    pendingPublishRef.current = null;
    if (pending === null || pending.signature === lastPublishedSignatureRef.current) return;
    if (publishAndroidWidgetDashboard(pending.json)) {
      lastPublishedSignatureRef.current = pending.signature;
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- flushes pending widget JSON synchronously before Android suspends background JS timers
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") flushPendingPublish();
    });
    return () => {
      subscription.remove();
      flushPendingPublish();
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes deduplicated dashboard widget JSON to the Android native bridge while active
  useEffect(() => {
    if (!appActive || !catalog.isReady || !appearanceReady) return;
    const signature = `${kindsKey}\n${json}`;
    if (signature === lastPublishedSignatureRef.current) {
      pendingPublishRef.current = null;
      if (publishTimerRef.current !== null) {
        clearTimeout(publishTimerRef.current);
        publishTimerRef.current = null;
      }
      return;
    }
    pendingPublishRef.current = { signature, json };
    if (lastPublishedSignatureRef.current === null) {
      flushPendingPublish();
      return;
    }
    if (publishTimerRef.current === null) {
      publishTimerRef.current = setTimeout(() => {
        publishTimerRef.current = null;
        flushPendingPublish();
      }, PUBLISH_COALESCE_MS);
    }
  }, [appActive, appearanceReady, catalog.isReady, json, kindsKey]);

  return null;
}

// The launcher needs the existing host and quota catalog before the first widget is placed.
// Reading the presentation does not initiate provider refreshes or resource streams.
function WidgetPickerSeed() {
  const { themeAppearance } = useAppearancePreferences();
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- seed the native picker with existing readings only
  useEffect(() => {
    if (!catalog.isReady) return;
    const nowMs = Date.now();
    const hosts = [...presentations]
      .filter(([, p]) => p.entry.enabled && p.entry.unsupportedReason === undefined)
      .map(([environmentId, presentation]) => ({
        id: environmentId,
        name: presentation.entry.target.label || String(environmentId),
        online: presentation.connection.phase === "connected",
        limits: buildHostLimits({ environmentId, presentation, nowMs }).limits,
      }));
    publishAndroidWidgetDashboard(JSON.stringify({ light: themeAppearance === "light", hosts }));
  }, [catalog.isReady, presentations, themeAppearance]);
  return null;
}

function AndroidWidgetDataCoordinator() {
  const [kinds, setKinds] = useState<ReadonlySet<AndroidDashboardKind>>(() =>
    readInstalledDashboardKinds(),
  );
  const [appActive, setAppActive] = useState(() => AppState.currentState === "active");

  const refreshInstalledKinds = useEffectEvent(() => {
    const next = readInstalledDashboardKinds();
    setKinds((previous) =>
      dashboardKindsKey(previous) === dashboardKindsKey(next) ? previous : next,
    );
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tracks Android foreground transitions and re-reads installed home-screen widget kinds on resume
  useEffect(() => {
    const changeSubscription = AppState.addEventListener("change", (state) => {
      const active = state === "active";
      setAppActive(active);
      if (active) refreshInstalledKinds();
    });
    const focusSubscription = AppState.addEventListener("focus", refreshInstalledKinds);
    return () => {
      changeSubscription.remove();
      focusSubscription.remove();
    };
  }, []);

  if (kinds.size === 0) return <WidgetPickerSeed />;
  return (
    <AndroidWidgetDashboardPublisher
      kinds={kinds}
      kindsKey={dashboardKindsKey(kinds)}
      appActive={appActive}
    />
  );
}

/** Android-only coordinator pushing installed dashboard widget snapshots to T3WidgetExpiry. */
export function AndroidWidgetData() {
  if (Platform.OS !== "android") return null;
  return <AndroidWidgetDataCoordinator />;
}
