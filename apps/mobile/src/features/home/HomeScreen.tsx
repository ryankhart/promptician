import { useGT, useMessages } from "gt-react-native";

import { useContentTopInset } from "../../components/ui/useBarInset";
import { usePaneRole } from "../../components/ui/Pane";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { useActiveNewTask } from "../../state/active-new-task";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import type { LegendListRef } from "@legendapp/list/react-native";
import { AnimatedLegendList } from "@legendapp/list/reanimated";
import { THREAD_LIST_ROW_LAYOUT } from "../threads/threadListAnimations";
import {
  type EnvironmentProject,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { pickableProjectGroups } from "@t3tools/client-runtime/state/project-grouping";
import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import type { ThreadSelectionState } from "@t3tools/client-runtime/state/thread-selection";
import { type EnvironmentId, type SidebarProjectGroupingMode } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import {
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  Platform,
  ScrollView,
  useWindowDimensions,
  View,
  type ScrollViewProps,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { NativeScrollViewMarker as ScrollViewMarker } from "../../native/NativeScrollViewMarker";
import { GestureDetector, useNativeGesture } from "react-native-gesture-handler";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cn } from "../../lib/cn";
import {
  ANDROID_READING_MAX_WIDTH,
  deriveCenteredContentHorizontalPadding,
} from "../../lib/layout";
import { EmptyState } from "../../components/ui/EmptyState";
import { FloatingActionButton } from "../../components/ui/FloatingActionButton";
import type { WorkspaceEnvironment, WorkspaceState } from "../../state/workspaceModel";
import { useSavedEnvironmentLabels } from "../../state/use-remote-environment-registry";
import { scopedProjectKey, scopedThreadKey } from "../../lib/scopedEntities";
import { NativePrimaryColumnContext } from "../../native/v5-workspace-context";
import { nativeHeaderScrollEdgeEffects } from "../../native/scrollEdgeEffects";
import {
  useNativeColumnLayoutMetrics,
  useNativeLayoutMetrics,
} from "../../native/native-layout-metrics";
import { useWorkspaceListEmptyTopInset } from "../layout/workspace/workspace-list-insets";
import { useNativeWorkspaceColumnsSupported } from "../../native/NativeWorkspaceColumns";
import { requestThreadMessageJump } from "../threads/threadMessageJump";
import { useThreadListSearchMatches } from "../threads/useThreadListSearchMatches";
import {
  useThreadListProjectFolders,
  useThreadListV2,
  useThreadListV2SnoozePresets,
} from "../threads/useThreadListV2";
import { useSidebarRowThreadKey } from "../threads/useSidebarRowThreadKey";
import { useThreadListNow } from "../threads/use-thread-list-now";
import { useSearchScrollRestoration } from "../layout/workspace/useSearchScrollRestoration";
import { useThreadJumpShortcuts } from "../keyboard/threadKeyboardShortcuts";
import { threadListEnvironmentsAtom } from "../../state/presentation";
import { threadRowPermissionsAtom } from "../../state/thread-row-permissions-atom";
import { DEFAULT_THREAD_ROW_PERMISSIONS } from "../../state/thread-row-permissions";
import type { PendingNewTask } from "../../state/use-pending-new-tasks";
import { useQueuedThreadKeys } from "../../state/use-thread-outbox";
import { showMoreOlderSettled } from "../../state/olderSettledShelf";
import { useThreadRowLayout } from "../threads/thread-row-layout";
import {
  renderThreadListV2ProjectFolderRow,
  ThreadListV2PendingRow,
  ThreadListV2PinnedHeader,
  ThreadListV2Row,
  ThreadListV2ThreadsHeader,
  ThreadListV2SettledShelfHeader,
  ThreadListV2ShowMoreRow,
  ThreadListV2SnoozedShelfHeader,
  ThreadListV2WorkingShelfHeader,
} from "../threads/thread-list-v2-items";
import { useThreadRowProviderInstanceResolver } from "../threads/thread-provider-instance";
import { useOpenThreadPullRequests } from "../threads/use-open-thread-pull-requests";
import type { ThreadPrPresentation } from "../../state/thread-pr-presentation";
import {
  isThreadListV2ListItem,
  threadListV2ListItemsAreEqual,
  THREAD_LIST_V2_SETTLED_INITIAL_COUNT,
  THREAD_LIST_V2_SETTLED_PAGE_COUNT,
  type ThreadListPinnedSection,
  type ThreadListV2ListItem,
  type ThreadListV2PinnedBand,
} from "../threads/threadListV2";
import {
  insertThreadListShelfSpacer,
  ThreadListV2ShelfSpacer,
  useThreadListShelfAnchor,
  type ThreadListV2ShelfSpacerItem,
} from "../threads/thread-list-shelf-anchor";
import { useThreadListScrollAnchor } from "../threads/thread-list-scroll-anchor";
import { useThreadListV2ShelfPreferences } from "../threads/use-thread-list-v2-shelf-preferences";
import type { HomeListFilterMenuEnvironment } from "./home-list-filter-menu";
import {
  buildHomeProjectScopes,
  homeProjectIconFallbacksByKey,
  findHomeProjectScope,
  type HomeProjectSortOrder,
  sortHomeProjectScopes,
} from "./homeThreadList";
import { createSwipeRowActivation } from "./swipe-row-activation";
import { SwipeableScrollGateProvider, useSwipeableScrollGate } from "./thread-swipe-actions";
import { WorkingDrawer } from "./WorkingDrawer";
import { FabTopContext, useFabScroll } from "./FabScrollContext";
import { useAndroidFloatingTabs } from "../settings/appearance/AppearancePreferencesProvider";
import { holdLaunchSplashForHomeRows, settleLaunchSplashHomeRows } from "./home-launch-splash";
import {
  useWorkspaceTabControls,
  useWorkspaceTabsSelector,
} from "../layout/workspace/WorkspaceTabsContext";
import { ThreadListFilters } from "./ThreadListFilters";
import { deriveHomeEmptyState } from "./home-empty-state";
import {
  clearPendingReveal,
  revealReturnTarget,
  SETTLED_SHELF_PULSE_KEY,
  startReturnPulse,
  usePendingReveal,
} from "./return-pulse";
import type { OpenThread } from "./HostPressurePill";
import { ThreadUndoNotice } from "./ThreadUndoNotice";
import {
  useThreadListSelection,
  type BulkThreadListHandlers,
} from "../threads/ThreadListSelectionBar";

interface HomeScreenProps {
  /** Whether this list is the one on screen; see `useHomeRouteVisible`. */
  readonly visible: boolean;
  readonly selection: ThreadSelectionState;
  readonly onSelectionChange: (
    next: ThreadSelectionState | ((current: ThreadSelectionState) => ThreadSelectionState),
  ) => void;
  readonly onHasSelectableThreadsChange?: (hasSelectableThreads: boolean) => void;
  readonly bulkActions: BulkThreadListHandlers;
  readonly onOpenThread: OpenThread;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly pendingTasks: ReadonlyArray<PendingNewTask>;
  readonly catalogState: WorkspaceState;
  readonly environments: ReadonlyArray<
    HomeListFilterMenuEnvironment & Pick<WorkspaceEnvironment, "connectionState">
  >;
  readonly searchQuery: string;
  readonly selectedEnvironmentId: EnvironmentId | null;
  readonly selectedProjectKey: string | null;
  readonly projectSortOrder: HomeProjectSortOrder;
  readonly projectGroupingMode: SidebarProjectGroupingMode;
  /** "exclude" leaves pinned threads to the pinned drawer, which lists them with "only". */
  readonly pinnedSection?: ThreadListPinnedSection;
  /** The clearer list: pinned threads under a foldable header, with independent scrolling. */
  readonly pinnedBand?: ThreadListV2PinnedBand | null;
  readonly onTogglePinnedBand?: () => void;
  /** A list stacked with others: no undo notice and no room left for the New thread button. */
  readonly embedded?: boolean;
  readonly onSearchQueryChange: (query: string) => void;
  readonly onEnvironmentChange: (environmentId: EnvironmentId | null) => void;
  readonly onProjectChange: (projectKey: string | null) => void;
  readonly onAddConnection: () => void;
  readonly onOpenSettings: () => void;
  readonly onStartNewTask: () => void;
  readonly onSelectThread: (thread: EnvironmentThreadShell) => void;
  readonly onArchiveThread: (thread: EnvironmentThreadShell) => void;
  readonly onDeleteThread: (thread: EnvironmentThreadShell) => void;
  readonly onSettleThread: (thread: EnvironmentThreadShell) => Promise<boolean>;
  readonly onSnoozeThread: (
    thread: EnvironmentThreadShell,
    snoozedUntil: string,
  ) => Promise<boolean>;
  readonly onUnsnoozeThread: (thread: EnvironmentThreadShell) => Promise<boolean>;
  readonly onUnsettleThread: (thread: EnvironmentThreadShell) => void;
  readonly onPinThread: (thread: EnvironmentThreadShell) => Promise<boolean>;
  readonly onUnpinThread: (thread: EnvironmentThreadShell) => Promise<boolean>;
  readonly onSetThreadAutoSettle: (
    thread: EnvironmentThreadShell,
    enabled: boolean,
  ) => Promise<boolean>;
  readonly onRenameThread: (thread: EnvironmentThreadShell) => void;
  readonly onRegenerateThreadTitle: (thread: EnvironmentThreadShell) => Promise<boolean>;
  readonly onSelectPendingTask: (pendingTask: PendingNewTask) => void;
  readonly onDeletePendingTask: (pendingTask: PendingNewTask) => void;
  readonly onNewThreadOnBranch: (thread: EnvironmentThreadShell) => void;
  readonly onNewThreadInProject: (project: EnvironmentProject) => void;
}

const ESTIMATED_THREAD_LIST_V2_ROW_HEIGHT = 72;

type HomeListItem = ThreadListV2ListItem | ThreadListV2ShelfSpacerItem;
// Rows away from the viewport skip their swipe actions (see
// swipe-row-activation), so render further ahead: a fast fling then reaches
// rows that are already built instead of rows still being rebuilt.
const THREAD_LIST_V2_DRAW_DISTANCE = 1_000;

function HomeTopContentSpacer() {
  return <View className="h-4" />;
}

function HomeScrollView(props: ComponentProps<typeof ScrollView>) {
  const primaryColumn = use(NativePrimaryColumnContext);
  const sidebarSurface = usePaneRole() === "sidebar" && primaryColumn !== null;
  if (Platform.OS !== "ios") return <ScrollView {...props} />;

  // Register the scroll view explicitly; layout and header siblings hide it from UIKit.
  return (
    <ScrollViewMarker
      style={{ flex: 1 }}
      scrollEdgeEffects={{
        ...nativeHeaderScrollEdgeEffects(Platform.OS, Platform.Version),
        top: Number.parseInt(String(Platform.Version), 10) >= 27 ? "automatic" : "soft",
      }}
    >
      <ScrollView
        {...props}
        // UIKit's scroll-edge material needs the scroll view's own surface color.
        className={cn(props.className, sidebarSurface ? "bg-drawer" : "bg-screen")}
      />
    </ScrollViewMarker>
  );
}

function renderHomeScrollView(props: ScrollViewProps) {
  // The list passes its content and ref in these props; keep the marker inside the real ScrollView.
  return <HomeScrollView {...props} />;
}

export function HomeScreen(props: HomeScreenProps) {
  const gt = useGT();
  const rowLayout = useThreadRowLayout();
  const m = useMessages();
  const usesNativeWorkspaceColumns = useNativeWorkspaceColumnsSupported();
  const workspace = useWorkspaceTabControls();
  const threadsTab = useWorkspaceTabsSelector((state) => state.tabs.threads);
  const [initialScrollOffset] = useState(() => workspace?.getScrollOffset("threads") ?? 0);
  const primaryColumn = use(NativePrimaryColumnContext);
  const sidebarSurface = usePaneRole() === "sidebar" && primaryColumn !== null;
  const contentBackground = sidebarSurface ? "bg-drawer" : "bg-screen";
  const containerClassName = cn(
    "flex-1",
    Platform.OS === "android" ? "bg-header" : contentBackground,
  );
  const columnMetrics = useNativeColumnLayoutMetrics();
  const activeNewTask = useActiveNewTask();
  const sidebarRowThreadKey = useSidebarRowThreadKey(primaryColumn?.selectedThreadKey ?? null);
  const selectedThreadKey = activeNewTask ? null : sidebarRowThreadKey;
  const fullSwipeWidth = primaryColumn && columnMetrics ? columnMetrics.width - 20 : undefined;
  const queuedThreadKeys = useQueuedThreadKeys();
  const openSwipeableRef = useRef<SwipeableMethods | null>(null);
  const homeScrollGesture = useNativeGesture();
  const insets = useSafeAreaInsets();
  const contentTopInset = useContentTopInset();
  const emptyTopInset = useWorkspaceListEmptyTopInset();
  const fabTop = use(FabTopContext);
  const floatingTabsEnabled = useAndroidFloatingTabs();
  const screenMetrics = useNativeLayoutMetrics();
  const contentSideInsets = usesNativeWorkspaceColumns
    ? (columnMetrics ?? screenMetrics)?.safeArea
    : undefined;
  // Wide Android lists need reading-width gutters to clear edges and camera cutouts.
  const { width: windowWidth } = useWindowDimensions();
  const androidListGutter =
    Platform.OS === "android"
      ? deriveCenteredContentHorizontalPadding({
          viewportWidth: windowWidth,
          maxContentWidth: ANDROID_READING_MAX_WIDTH,
          minimumPadding: 0,
        })
      : 0;
  const iosBottomClearance = Math.max(
    columnMetrics?.safeArea.bottom ?? insets.bottom,
    24,
    workspace?.bottomClearance ?? 0,
  );
  const searchEnvironmentIds =
    props.selectedEnvironmentId === null
      ? props.environments
          .filter((environment) => environment.connectionState === "connected")
          .map((environment) => environment.environmentId)
      : props.environments.some(
            (environment) =>
              environment.environmentId === props.selectedEnvironmentId &&
              environment.connectionState === "connected",
          )
        ? [props.selectedEnvironmentId]
        : [];
  const handleSwipeableWillOpen = (methods: SwipeableMethods) => {
    if (openSwipeableRef.current !== methods) {
      openSwipeableRef.current?.close();
      openSwipeableRef.current = methods;
    }
  };

  const handleSwipeableClose = (methods: SwipeableMethods) => {
    if (openSwipeableRef.current === methods) {
      openSwipeableRef.current = null;
    }
  };

  const handleScrollBeginDrag = () => {
    openSwipeableRef.current?.close();
  };
  const openThreadPullRequests = useOpenThreadPullRequests();
  const handleOpenThreadPullRequests = (
    thread: EnvironmentThreadShell,
    pr: ThreadPrPresentation,
  ) => {
    openSwipeableRef.current?.close();
    openThreadPullRequests(thread, pr);
  };
  const onFabScroll = useFabScroll();
  const listRef = useRef<LegendListRef>(null);
  const searchMode = threadsTab?.searchMode;
  const restoredOffset = threadsTab?.scrollOffset;
  useSearchScrollRestoration(searchMode, () => {
    if (restoredOffset === undefined) return;
    void listRef.current?.scrollToOffset({
      offset: restoredOffset - contentTopInset,
      animated: false,
    });
  });
  const swipeRowActivation = createSwipeRowActivation();
  const activateVisibleRows = (rows: ReadonlyArray<HomeListItem>) => {
    const state = listRef.current?.getState();
    if (state === undefined || !(state.end >= 0)) return;
    swipeRowActivation.activate(
      rows.slice(Math.max(0, state.start - 2), state.end + 3).map((row) => row.key),
    );
  };
  // Status-bar, accessibility and programmatic scrolls bypass the gate; activate visible rows after settling.
  const activationTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the row activation timer on unmount
  useEffect(() => () => clearTimeout(activationTimerRef.current), []);
  const handleListScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    onFabScroll?.(event);
    if (workspace)
      workspace.recordScrollOffset(
        "threads",
        Math.max(0, event.nativeEvent.contentOffset.y + contentTopInset),
      );
    clearTimeout(activationTimerRef.current);
    activationTimerRef.current = setTimeout(
      () => activateVisibleRows(listRef.current?.getState().data ?? []),
      200,
    );
  };
  const trackListTouches = (event: GestureResponderEvent, started: boolean) => {
    const { changedTouches, touches } = event.nativeEvent;
    swipeRowActivation.trackTouches(
      started ? changedTouches.map((touch) => String(touch.identifier)) : [],
      touches.map((touch) => String(touch.identifier)),
    );
  };
  const pinnedGate = useSwipeableScrollGate();
  const { swipeEnabled, scrollGateHandlers } = useSwipeableScrollGate({
    onScroll: handleListScroll,
    onScrollBeginDrag: handleScrollBeginDrag,
  });

  const { projects, selectedEnvironmentId, projectGroupingMode } = props;
  const projectScopes = useMemo(
    () =>
      buildHomeProjectScopes(
        {
          projects,
          environmentId: selectedEnvironmentId,
          projectGroupingMode,
        },
        m,
      ),
    [projects, selectedEnvironmentId, projectGroupingMode, m],
  );
  const projectIconFallbacksByKey = useMemo(
    () => homeProjectIconFallbacksByKey(projectScopes),
    [projectScopes],
  );
  const hasSearchQuery = props.searchQuery.trim().length > 0;
  const projectByKey = (() => {
    const map = new Map<string, EnvironmentProject>();
    for (const project of props.projects) {
      map.set(scopedProjectKey(project.environmentId, project.id), project);
    }
    return map;
  })();

  const v2ProjectScopeKey = props.selectedProjectKey;
  // An archived project's filter reads as all projects, matching the filter menu.
  const v2ScopedProjectGroup = findHomeProjectScope(
    pickableProjectGroups(projectScopes),
    v2ProjectScopeKey,
  );
  const v2ProjectTitleByProjectKey = useMemo(
    () =>
      new Map(
        projectScopes.flatMap((scope) =>
          scope.projectRefs.map(
            (projectRef) =>
              [
                scopedProjectKey(projectRef.environmentId, projectRef.projectId),
                scope.title,
              ] as const,
          ),
        ),
      ),
    [projectScopes],
  );
  const environmentLabelsById = useSavedEnvironmentLabels();
  const {
    search: threadSearch,
    searchMatches: threadSearchMatchByKey,
    projectTitleByKey: searchProjectTitleByKey,
    environmentLabelById: searchEnvironmentLabelById,
  } = useThreadListSearchMatches({
    threads: props.threads,
    projects: props.projects,
    environmentLabelsById,
    environmentIds: searchEnvironmentIds,
    projectRefs: v2ScopedProjectGroup?.projectRefs ?? null,
    query: props.searchQuery,
  });
  const handleSettleThread = props.onSettleThread;
  const handleSnoozeThread = props.onSnoozeThread;
  const handleUnsnoozeThread = props.onUnsnoozeThread;
  const handlePinThread = props.onPinThread;
  const handleUnpinThread = props.onUnpinThread;
  const handleSetThreadAutoSettle = props.onSetThreadAutoSettle;
  const handleRegenerateThreadTitle = props.onRegenerateThreadTitle;
  const handleRenameThread = props.onRenameThread;
  const handleDeleteThread = props.onDeleteThread;
  const handleUnsettleThread = props.onUnsettleThread;
  const [noticeClearance, setNoticeClearance] = useState(0);
  const [settledVisibleCount, setSettledVisibleCount] = useState(
    THREAD_LIST_V2_SETTLED_INITIAL_COUNT,
  );
  const settledResetKey = `${props.selectedEnvironmentId ?? "all"}:${v2ProjectScopeKey ?? "all"}:${props.searchQuery.trim()}`;
  const [lastSettledResetKey, setLastSettledResetKey] = useState(settledResetKey);
  if (lastSettledResetKey !== settledResetKey) {
    setLastSettledResetKey(settledResetKey);
    setSettledVisibleCount(THREAD_LIST_V2_SETTLED_INITIAL_COUNT);
  }
  const showMoreSettled = () =>
    setSettledVisibleCount((count) => count + THREAD_LIST_V2_SETTLED_PAGE_COUNT);
  const {
    loaded: shelfPreferencesLoaded,
    settledShelfExpanded,
    snoozedShelfExpanded,
    workingShelfEnabled,
    workingShelfExpanded,
    scrollToThreadOnBack,
    returnPulseMs,
    returnPulseFullWidth,
    returnBlinkCount,
    boringSidebarEnabled,
    collapsedProjectFolderKeys,
    toggleSettledShelf,
    toggleSnoozedShelf,
    toggleWorkingShelf,
    toggleProjectFolder,
  } = useThreadListV2ShelfPreferences();
  const {
    projectFolders,
    scopeByKey: folderScopeByKey,
    preferredProjectKey: preferredFolderProjectKey,
    toggleShowAll: toggleProjectFolderShowAll,
    resolveNewThreadProject,
  } = useThreadListProjectFolders({
    enabled: boringSidebarEnabled,
    projectScopes,
    threads: props.threads,
    filterScope: v2ScopedProjectGroup,
    collapsedKeys: collapsedProjectFolderKeys,
    selectedThreadKey,
  });
  const now = useThreadListNow(props.threads);
  const listEnvironments = useAtomValue(threadListEnvironmentsAtom);
  const {
    providersByEnvironmentId,
    machineByEnvironmentId,
    settlementEnvironmentIds,
    snoozeEnvironmentIds,
    snoozePresetsByEnvironmentId,
    stalledTurnFlagMinutesByEnvironmentId,
    pinningEnvironmentIds,
    autoSettleOptOutEnvironmentIds,
    titleRegenerationEnvironmentIds,
  } = listEnvironments;
  const rowPermissionsByEnvironmentId = useAtomValue(threadRowPermissionsAtom);
  const { locale: snoozeMenuLocale, presetsByEnvironment: resolvedSnoozePresets } =
    useThreadListV2SnoozePresets(snoozePresetsByEnvironmentId, now);
  const resolveProviderInstance = useThreadRowProviderInstanceResolver(providersByEnvironmentId);
  const useDrawer =
    Platform.OS === "android" &&
    !sidebarSurface &&
    !props.embedded &&
    !hasSearchQuery &&
    (searchMode === undefined || searchMode === "resting") &&
    (props.pinnedSection === "include" || props.pinnedSection === "exclude");
  const {
    layout: threadListV2Layout,
    items: threadListV2Items,
    contentOnlyThreadKeys,
    olderSettledShelf,
  } = useThreadListV2({
    threads: props.threads,
    pendingTasks: props.pendingTasks,
    environmentId: props.selectedEnvironmentId,
    projectRefs: v2ScopedProjectGroup === null ? null : v2ScopedProjectGroup.projectRefs,
    searchQuery: props.searchQuery,
    searchMatches: threadSearchMatchByKey,
    projectTitleByKey: searchProjectTitleByKey,
    ...(searchEnvironmentLabelById === undefined
      ? {}
      : { environmentLabelById: searchEnvironmentLabelById }),
    settlementEnvironmentIds,
    snoozeEnvironmentIds,
    queuedThreadKeys,
    settledLimit: settledVisibleCount,
    now,
    shelfPreferencesLoaded,
    workingShelfEnabled,
    workingShelfExpanded: useDrawer || workingShelfExpanded,
    projectFolders,
    snoozedShelfExpanded,
    settledShelfExpanded,
    selectedThreadKey,
    pinnedSection: props.pinnedSection,
    pinnedBand: props.pinnedBand ?? null,
  });
  // Called as `props.onSelectThread(...)`, the compiler would cache this handler on the whole
  // props object, which is new on every render of Home's parent.
  const { onSelectThread, onNewThreadInProject } = props;
  // A row listed for a message match opens the thread at that message, by
  // tap or by shortcut.
  const selectThread = (thread: EnvironmentThreadShell) => {
    const key = threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id });
    const messageId = contentOnlyThreadKeys.has(key)
      ? threadSearchMatchByKey.get(key)?.messageId
      : undefined;
    if (messageId) {
      requestThreadMessageJump(scopedThreadKey(thread.environmentId, thread.id), messageId);
    }
    onSelectThread(thread);
  };
  const visibleThreads = threadListV2Items.flatMap((item) =>
    item.type === "v2-thread" ? [item.item.thread] : [],
  );
  const hasVisibleThreads = visibleThreads.length > 0;
  const { onHasSelectableThreadsChange } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors filtered visible thread availability up to HomeRouteScreen's Android header filter menu
  useEffect(() => {
    onHasSelectableThreadsChange?.(hasVisibleThreads);
  }, [hasVisibleThreads, onHasSelectableThreadsChange]);
  const {
    selectionMode,
    selectedThreadKeys,
    startSelection,
    toggleSelection,
    cancelSelection,
    selectionBar,
  } = useThreadListSelection({
    selection: props.selection,
    onSelectionChange: props.onSelectionChange,
    visibleThreads,
    active: props.visible,
    now,
    listEnvironments,
    rowPermissionsByEnvironmentId,
    resolvedSnoozePresets,
    queuedThreadKeys,
    actions: props.bulkActions,
    onBeforeEnterSelection: () => openSwipeableRef.current?.close(),
  });
  const pinScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const pinOffsets = useRef(new Map<string, number>());
  const pinnedStart = props.pinnedBand
    ? threadListV2Items.findIndex((item) => item.type === "v2-pinned-header")
    : -1;
  const pinnedEnd =
    pinnedStart < 0 ? -1 : threadListV2Items.findIndex((item) => item.type === "v2-threads-header");
  const pinnedRows = pinnedStart < 0 ? [] : threadListV2Items.slice(pinnedStart + 1, pinnedEnd);
  const mainItems =
    pinnedStart < 0
      ? threadListV2Items
      : [...threadListV2Items.slice(0, pinnedStart), ...threadListV2Items.slice(pinnedEnd)];
  const workingHeader = useDrawer
    ? mainItems.find((item) => item.type === "v2-working-shelf")
    : undefined;
  const workingStart = workingHeader ? mainItems.indexOf(workingHeader) : -1;
  const workingEnd = workingStart + 1 + (workingHeader?.count ?? 0);
  const drawerRows = workingHeader
    ? mainItems.slice(workingStart + 1, workingEnd).filter((item) => item.type === "v2-thread")
    : [];
  const listItems = workingHeader
    ? [...mainItems.slice(0, workingStart), ...mainItems.slice(workingEnd)]
    : mainItems;
  const homeListItems = insertThreadListShelfSpacer(listItems);
  const [drawerHeight, setDrawerHeight] = useState(0);
  const pinnedOnly = props.pinnedSection === "only";
  // The drawer explains its own emptiness; the full-screen empty state is about having no threads.
  const hasAnyThreads =
    pinnedOnly ||
    props.threads.some((thread) => thread.archivedAt === null) ||
    props.pendingTasks.length > 0 ||
    threadListV2Layout.settledCount > 0 ||
    (boringSidebarEnabled &&
      (props.projects.some((project) => project.pinnedAt != null && project.archivedAt == null) ||
        v2ScopedProjectGroup !== null ||
        (threadListV2Layout.projectFolders?.length ?? 0) > 0));
  const bottomClearance = props.embedded
    ? 8
    : Math.max(
        noticeClearance,
        Platform.OS === "ios"
          ? iosBottomClearance
          : floatingTabsEnabled && workspace
            ? workspace.bottomClearance
            : Math.max(insets.bottom, 16, (fabTop ?? 0) + 12),
      );
  const listPaddingBottom = bottomClearance + (workingHeader ? drawerHeight : 0);
  const shelfAnchor = useThreadListShelfAnchor({
    listRef,
    listMounted: hasAnyThreads && (Platform.OS !== "android" || threadListV2Items.length > 0),
    estimatedItemSize: ESTIMATED_THREAD_LIST_V2_ROW_HEIGHT,
    nativeTopInset: Platform.OS === "ios" ? contentTopInset : 0,
    paddingBottom: listPaddingBottom,
    hasShelves: homeListItems !== listItems,
  });
  const { bindContainer, maintainVisibleContentPosition } = useThreadListScrollAnchor(
    homeListItems,
    props.visible &&
      !hasSearchQuery &&
      (searchMode === undefined || searchMode === "resting") &&
      activeNewTask === null &&
      shelfPreferencesLoaded,
    props.selectedEnvironmentId,
    v2ScopedProjectGroup?.key ?? null,
    () => listRef.current?.getState(),
  );
  useThreadJumpShortcuts(threadListV2Items, selectThread, props.onSelectPendingTask);
  const listHeaderHeightRef = useRef(0);
  // LegendList counts a half-hidden row as visible, and the New thread button covers the
  // list's bottom edge, so work out "fully visible" here.
  const scrollRowFullyIntoView = async (list: LegendListRef, index: number) => {
    if (Platform.OS !== "android") {
      await list.scrollIndexIntoView({ index, animated: true });
      return;
    }
    const state = list.getState();
    const top = (state.positionAtIndex(index) ?? 0) + listHeaderHeightRef.current;
    // Rows that aren't drawn yet report no size.
    const size = state.sizeAtIndex(index) || ESTIMATED_THREAD_LIST_V2_ROW_HEIGHT;
    // The floating New thread button covers the list's bottom edge.
    const visibleLength =
      state.scrollLength - (workingHeader ? listPaddingBottom : Math.max(fabTop ?? 0, 16));
    if (top < state.scroll + listHeaderHeightRef.current) {
      // Keep the header's breathing room above the first rows.
      await list.scrollToOffset({
        offset: Math.max(0, top - listHeaderHeightRef.current),
        animated: true,
      });
    } else if (top + size > state.scroll + visibleLength) {
      await list.scrollToOffset({ offset: top + size - visibleLength, animated: true });
    }
  };
  const wasVisibleRef = useRef(props.visible);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- coming back into view from a thread queues a reveal of that thread's row
  useEffect(() => {
    const wasVisible = wasVisibleRef.current;
    wasVisibleRef.current = props.visible;
    if (props.visible === true && wasVisible === false)
      revealReturnTarget({
        scrollToThreadOnBack,
        returnPulseMs,
        returnPulseFullWidth,
        returnBlinkCount,
      });
  }, [props.visible, scrollToThreadOnBack, returnPulseMs, returnPulseFullWidth, returnBlinkCount]);
  const pendingReveal = usePendingReveal();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls a queued thread row into view once it is listed, then pulses it
  useEffect(() => {
    if (pendingReveal === null || props.visible === false) return;
    const now = Date.now();
    if (now > pendingReveal.expiresAt) {
      clearPendingReveal(pendingReveal);
      return;
    }
    const pin = pinnedRows.find(
      (row) =>
        row.type === "v2-thread" &&
        scopedThreadKey(row.item.thread.environmentId, row.item.thread.id) ===
          pendingReveal.threadKey,
    );
    if (pin) {
      const timer = setTimeout(
        () => {
          clearPendingReveal(pendingReveal);
          if (pendingReveal.scroll) {
            pinScroll.current?.scrollTo({
              y: pinOffsets.current.get(pin.key) ?? 0,
              animated: false,
            });
          }
          startReturnPulse(pendingReveal.threadKey, pendingReveal);
        },
        Math.max(0, pendingReveal.notBefore - now),
      );
      return () => clearTimeout(timer);
    }
    if (
      pinnedStart >= 0 &&
      !props.pinnedBand?.expanded &&
      threadListV2Layout.items.some(
        ({ pinned, thread }) =>
          pinned && scopedThreadKey(thread.environmentId, thread.id) === pendingReveal.threadKey,
      )
    ) {
      clearPendingReveal(pendingReveal);
      return;
    }
    const index = homeListItems.findIndex(
      (item) =>
        item.type === "v2-thread" &&
        // After Undo, wait for the row to leave the Settled section before pointing at it.
        (pendingReveal.settledShelfFallback || item.item.variant !== "slim") &&
        scopedThreadKey(item.item.thread.environmentId, item.item.thread.id) ===
          pendingReveal.threadKey,
    );
    const shelfIndex =
      index < 0 &&
      pendingReveal.settledShelfFallback &&
      threadListV2Layout.listedSettledThreads.some(
        (thread) => scopedThreadKey(thread.environmentId, thread.id) === pendingReveal.threadKey,
      )
        ? homeListItems.findIndex((item) => item.type === "v2-settled-shelf")
        : -1;
    // Another list pane may own the target, or Undo may still be in flight.
    if (index < 0 && shelfIndex < 0) return;
    // Just settled into an open Settled section: point at it only where it already is on screen.
    const settledRow =
      index >= 0 &&
      homeListItems[index]?.type === "v2-thread" &&
      homeListItems[index].item.variant === "slim";
    const timer = setTimeout(
      () => {
        // Clearing re-runs this effect with nothing queued; the scroll below carries on.
        clearPendingReveal(pendingReveal);
        const list = listRef.current;
        if (index < 0) {
          // Settled into the folded shelf: point at the shelf only if it's already on screen,
          // and never expand it, which would move every row below.
          const state = list?.getState();
          if (shelfIndex >= 0 && state && shelfIndex >= state.start && shelfIndex <= state.end) {
            startReturnPulse(SETTLED_SHELF_PULSE_KEY, pendingReveal);
          }
          return;
        }
        if (settledRow || !pendingReveal.scroll) {
          const state = list?.getState();
          if (state && index >= state.start && index <= state.end) {
            startReturnPulse(pendingReveal.threadKey, pendingReveal);
          }
          return;
        }
        void (list ? scrollRowFullyIntoView(list, index) : Promise.resolve())
          .catch(() => undefined)
          .then(() => startReturnPulse(pendingReveal.threadKey, pendingReveal));
      },
      Math.max(0, pendingReveal.notBefore - now),
    );
    return () => clearTimeout(timer);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the scroll helper only reads refs and the list's live state when the timer fires
  }, [
    pendingReveal,
    props.visible,
    homeListItems,
    pinnedRows,
    pinnedStart,
    props.pinnedBand?.expanded,
    threadListV2Layout.items,
    threadListV2Layout.listedSettledThreads,
  ]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the list's visible range after commit to enable swipe gestures on those rows
  useEffect(() => {
    if (swipeEnabled) activateVisibleRows(homeListItems);
  }, [activateVisibleRows, homeListItems, swipeEnabled]);

  const homeItemsAreEqual = (previous: HomeListItem, item: HomeListItem): boolean => {
    if (previous.type === "v2-shelf-spacer" && item.type === "v2-shelf-spacer") {
      return true;
    }
    if (isThreadListV2ListItem(previous) && isThreadListV2ListItem(item)) {
      return threadListV2ListItemsAreEqual(previous, item);
    }
    return false;
  };

  const renderV2Item = ({
    item,
    gesture = homeScrollGesture,
  }: {
    readonly item: HomeListItem;
    readonly gesture?: typeof homeScrollGesture;
  }) => {
    if (item.type === "v2-pinned-header") {
      return (
        <ThreadListV2PinnedHeader
          count={item.count}
          expanded={item.expanded}
          attentionCount={item.attentionCount}
          onToggle={() => props.onTogglePinnedBand?.()}
          pane={sidebarSurface ? "sidebar" : "screen"}
        />
      );
    }
    if (item.type === "v2-threads-header") {
      return (
        <ThreadListV2ThreadsHeader
          count={item.count}
          pane={sidebarSurface ? "sidebar" : "screen"}
        />
      );
    }
    if (item.type === "v2-shelf-spacer") {
      return <ThreadListV2ShelfSpacer store={shelfAnchor.store} />;
    }
    if (item.type === "v2-pending") {
      const pendingScopeKey = scopedProjectKey(
        item.pendingTask.environmentId,
        item.pendingTask.projectId,
      );
      return (
        <ThreadListV2PendingRow
          pane={sidebarSurface ? "sidebar" : "screen"}
          pendingTask={item.pendingTask}
          selected={
            activeNewTask?.pendingKey === item.pendingTask.key ||
            (item.pendingTask.kind === "pending" &&
              scopedThreadKey(item.pendingTask.environmentId, item.pendingTask.message.threadId) ===
                selectedThreadKey)
          }
          project={projectByKey.get(pendingScopeKey) ?? null}
          projectIconFallbacks={projectIconFallbacksByKey.get(pendingScopeKey)}
          environmentLabel={
            environmentLabelsById.size > 1
              ? (environmentLabelsById.get(item.pendingTask.environmentId) ?? null)
              : null
          }
          environmentMachine={machineByEnvironmentId.get(item.pendingTask.environmentId)}
          showPendingDivider={item.showPendingDivider}
          showTrailingDivider={item.showTrailingDivider}
          onSelectPendingTask={props.onSelectPendingTask}
          onDeletePendingTask={props.onDeletePendingTask}
          fullSwipeWidth={fullSwipeWidth}
          onSwipeableClose={handleSwipeableClose}
          onSwipeableWillOpen={handleSwipeableWillOpen}
          simultaneousSwipeGesture={homeScrollGesture}
          activationKey={item.key}
        />
      );
    }
    if (item.type === "v2-project-folder" || item.type === "v2-project-folder-more") {
      return renderThreadListV2ProjectFolderRow({
        item,
        scopeByKey: folderScopeByKey,
        resolveNewThreadProject: (scope) =>
          resolveNewThreadProject(
            scope,
            (id) => rowPermissionsByEnvironmentId.get(id)?.canOperateThread ?? false,
          ),
        onNewThreadInProject,
        onToggle: toggleProjectFolder,
        onToggleShowAll: toggleProjectFolderShowAll,
        pane: sidebarSurface ? "sidebar" : "screen",
      });
    }
    if (item.type === "v2-working-shelf") {
      return (
        <ThreadListV2WorkingShelfHeader
          count={item.count}
          threads={item.threads}
          stalledTurnFlagMinutesByEnvironmentId={stalledTurnFlagMinutesByEnvironmentId}
          disabled={item.disabled}
          expanded={item.expanded}
          onToggle={toggleWorkingShelf}
          pane={sidebarSurface ? "sidebar" : "screen"}
        />
      );
    }
    if (item.type === "v2-snoozed-shelf") {
      return (
        <ThreadListV2SnoozedShelfHeader
          count={item.count}
          disabled={item.disabled}
          expanded={item.expanded}
          onToggle={toggleSnoozedShelf}
          pane={sidebarSurface ? "sidebar" : "screen"}
        />
      );
    }
    if (item.type === "v2-settled-shelf") {
      return (
        <ThreadListV2SettledShelfHeader
          count={item.count}
          disabled={item.disabled}
          expanded={item.expanded}
          onToggle={toggleSettledShelf}
          pane={sidebarSurface ? "sidebar" : "screen"}
        />
      );
    }
    const thread = item.item.thread;
    const threadKey = scopedThreadKey(thread.environmentId, thread.id);
    const rowPermissions =
      rowPermissionsByEnvironmentId.get(thread.environmentId) ?? DEFAULT_THREAD_ROW_PERMISSIONS;
    return (
      <ThreadListV2Row
        rowLayout={rowLayout}
        pane={sidebarSurface ? "sidebar" : "screen"}
        selected={threadKey === selectedThreadKey}
        selectionMode={selectionMode}
        multiSelected={selectedThreadKeys.has(threadKey)}
        onStartMultiSelect={startSelection}
        onToggleMultiSelect={toggleSelection}
        fullSwipeWidth={fullSwipeWidth}
        onNewThreadOnBranch={props.onNewThreadOnBranch}
        thread={thread}
        variant={item.item.variant}
        hasQueuedMessages={item.hasQueuedMessages}
        snoozed={item.item.snoozed}
        pinned={item.item.pinned}
        wokeAt={item.item.wokeAt}
        snoozePresetMinute={item.snoozePresetMinute}
        resolvedSnoozePresets={
          item.snoozePresetMinute === undefined
            ? undefined
            : resolvedSnoozePresets.get(thread.environmentId)
        }
        snoozeWakeLabelText={item.snoozeWakeLabelText}
        timeLabel={item.timeLabel}
        showTrailingDivider={item.showTrailingDivider}
        project={projectByKey.get(scopedProjectKey(thread.environmentId, thread.projectId)) ?? null}
        projectIconFallbacks={projectIconFallbacksByKey.get(
          scopedProjectKey(thread.environmentId, thread.projectId),
        )}
        providerInstance={resolveProviderInstance(thread)}
        providers={providersByEnvironmentId.get(thread.environmentId)}
        environmentLabel={
          environmentLabelsById.size > 1
            ? (environmentLabelsById.get(thread.environmentId) ?? null)
            : null
        }
        environmentMachine={machineByEnvironmentId.get(thread.environmentId)}
        searchMatch={
          // Only rows listed for their messages show one and open at it.
          contentOnlyThreadKeys.has(
            threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
          )
            ? threadSearchMatchByKey.get(
                threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
              )
            : undefined
        }
        searchQuery={threadSearch.query}
        onSelectThread={selectThread}
        onOpenThreadPullRequests={handleOpenThreadPullRequests}
        onDeleteThread={handleDeleteThread}
        onArchiveThread={props.onArchiveThread}
        onRenameThread={handleRenameThread}
        onRegenerateThreadTitle={handleRegenerateThreadTitle}
        titleRegenerationSupported={titleRegenerationEnvironmentIds.has(thread.environmentId)}
        canOperateThread={rowPermissions.canOperateThread}
        triageOnly={rowPermissions.triageOnly}
        canShareWithGuest={rowPermissions.canShareWithGuest}
        canMoveThreads={rowPermissions.canMoveThreads}
        settlementSupported={settlementEnvironmentIds.has(thread.environmentId)}
        onSettleThread={handleSettleThread}
        snoozeSupported={snoozeEnvironmentIds.has(thread.environmentId)}
        snoozePresets={snoozePresetsByEnvironmentId.get(thread.environmentId)}
        stalledTurnFlagMinutes={
          stalledTurnFlagMinutesByEnvironmentId.get(thread.environmentId) ?? null
        }
        pinningSupported={pinningEnvironmentIds.has(thread.environmentId)}
        autoSettleOptOutSupported={autoSettleOptOutEnvironmentIds.has(thread.environmentId)}
        onSnoozeThread={handleSnoozeThread}
        onUnsnoozeThread={handleUnsnoozeThread}
        onUnsettleThread={handleUnsettleThread}
        onPinThread={handlePinThread}
        onUnpinThread={handleUnpinThread}
        onSetThreadAutoSettle={handleSetThreadAutoSettle}
        onSwipeableClose={handleSwipeableClose}
        onSwipeableWillOpen={handleSwipeableWillOpen}
        simultaneousSwipeGesture={gesture}
        activationKey={item.key}
      />
    );
  };
  const v2KeyExtractor = (item: HomeListItem) => item.key;

  // extraData changes invalidate every visible row; put the minute clock on items to limit updates.
  const v2ExtraData = {
    snoozeMenuLocale,
    activeNewTask,
    projectByKey,
    projectIconFallbacksByKey,
    projectTitleByProjectKey: v2ProjectTitleByProjectKey,
    providersByEnvironmentId,
    machineByEnvironmentId,
    settlementEnvironmentIds,
    snoozeEnvironmentIds,
    pinningEnvironmentIds,
    autoSettleOptOutEnvironmentIds,
    titleRegenerationEnvironmentIds,
    snoozePresetsByEnvironmentId,
    rowPermissionsByEnvironmentId,
    environmentLabelsById,
    searchQuery: props.searchQuery,
    selectedThreadKey,
    selectionMode,
    selectedThreadKeys,
    preferredFolderProjectKey,
    folderScopeByKey,
    threadSearchMatchByKey,
    rowLayout,
  };

  const scopedProjectKeys =
    v2ScopedProjectGroup === null
      ? null
      : new Set(
          v2ScopedProjectGroup.projectRefs.map((ref) =>
            scopedProjectKey(ref.environmentId, ref.projectId),
          ),
        );
  const hasHiddenPinnedThreads =
    props.pinnedSection === "exclude" &&
    props.threads.some(
      (thread) =>
        thread.archivedAt === null &&
        thread.pinnedAt != null &&
        (props.selectedEnvironmentId === null ||
          thread.environmentId === props.selectedEnvironmentId) &&
        (scopedProjectKeys === null ||
          scopedProjectKeys.has(scopedProjectKey(thread.environmentId, thread.projectId))),
    );
  // A hidden list gets no layout, so it never reports its rows as laid out.
  const hasRowsToLayOut = props.visible && hasAnyThreads && threadListV2Items.length > 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the native launch splash, which is outside React, until the rows are gone or this list unmounts; a layout effect runs before the splash hides in this commit
  useLayoutEffect(() => {
    return hasRowsToLayOut ? holdLaunchSplashForHomeRows() : undefined;
  }, [hasRowsToLayOut]);
  const selectedEnvironmentLabel =
    props.selectedEnvironmentId === null
      ? null
      : (environmentLabelsById.get(props.selectedEnvironmentId) ?? "this environment");
  const emptyState = deriveHomeEmptyState(props.catalogState, props.projects.length, m);
  const bottomNotice = props.embedded ? null : (
    <ThreadUndoNotice
      visible={props.visible}
      onOpenThread={props.onOpenThread}
      onClearanceChange={setNoticeClearance}
      selectionBar={selectionBar}
    />
  );

  if (!hasAnyThreads) {
    return (
      <View className={containerClassName}>
        <ScreenContent
          flush={!pinnedOnly && !sidebarSurface}
          surface={sidebarSurface ? "drawer" : "screen"}
        >
          <View
            className={cn(
              "flex-1 items-center justify-center px-8",
              Platform.OS !== "android" && contentBackground,
            )}
            style={{
              paddingBottom:
                Platform.OS === "ios" ? iosBottomClearance : Math.max(insets.bottom, 24),
              paddingTop: emptyTopInset,
              paddingLeft: 32 + (contentSideInsets?.left ?? 0),
              paddingRight: 32 + (contentSideInsets?.right ?? 0),
            }}
          >
            <View className="w-full max-w-[430px]">
              <EmptyState
                title={emptyState.title}
                detail={emptyState.detail}
                actionLabel={emptyState.showsAddEnvironment ? gt`Add environment` : undefined}
                onAction={emptyState.showsAddEnvironment ? props.onAddConnection : undefined}
                action={
                  Platform.OS === "android" && emptyState.showsAddEnvironment ? (
                    <FloatingActionButton
                      label={gt`Add environment`}
                      icon="plus"
                      variant="extended"
                      tone="primary"
                      onPress={props.onAddConnection}
                    />
                  ) : undefined
                }
                variant="plain"
              />
              {emptyState.loading ? (
                <View className="mt-4 items-center">
                  <AppActivityIndicator colorClassName="accent-icon-muted" />
                </View>
              ) : null}
            </View>
          </View>
        </ScreenContent>
        {bottomNotice}
      </View>
    );
  }

  const listHeader = Platform.OS === "ios" || props.embedded ? undefined : <HomeTopContentSpacer />;

  const v2ListHeader = (
    <View
      onLayout={(event) => {
        listHeaderHeightRef.current = event.nativeEvent.layout.height;
      }}
    >
      {listHeader}
      {Platform.OS === "ios" && workspace ? (
        <ThreadListFilters
          gutter={sidebarSurface ? 8 : 0}
          environments={props.environments}
          projects={pickableProjectGroups(
            sortHomeProjectScopes({
              scopes: projectScopes,
              threads: props.threads,
              pendingTasks: [],
              projectSortOrder: "updated_at",
            }),
          ).map((scope) => ({
            key: scope.key,
            label: scope.title,
          }))}
          selectedEnvironmentId={props.selectedEnvironmentId}
          selectedProjectKey={props.selectedProjectKey}
          onEnvironmentChange={props.onEnvironmentChange}
          onProjectChange={props.onProjectChange}
          selectionActive={selectionMode}
          onToggleSelectionMode={
            visibleThreads.length > 0 || selectionMode
              ? () => (selectionMode ? cancelSelection() : startSelection())
              : undefined
          }
        />
      ) : null}
    </View>
  );

  const v2ListEmpty = pinnedOnly ? (
    <EmptyState
      title={gt`No pinned threads`}
      detail={gt`Pin a thread from its swipe actions to keep it here.`}
      variant="plain"
    />
  ) : hasSearchQuery && threadSearch.isPending ? (
    <EmptyState
      title={gt`Searching thread messages…`}
      detail={gt`Looking for "${{ query: props.searchQuery }}" in messages.`}
      variant={Platform.OS === "android" ? "plain" : undefined}
    />
  ) : hasSearchQuery && threadSearch.failed ? (
    <EmptyState
      title={gt`Search failed`}
      detail={gt`Couldn't search messages for "${{ query: props.searchQuery }}". Change the search to try again.`}
      variant={Platform.OS === "android" ? "plain" : undefined}
    />
  ) : hasSearchQuery ? (
    <EmptyState
      title={gt`No results`}
      detail={gt`No threads matching "${{ query: props.searchQuery }}".`}
      variant={Platform.OS === "android" ? "plain" : undefined}
    />
  ) : hasHiddenPinnedThreads ? (
    <EmptyState
      title={gt`Only pinned threads`}
      detail={gt`Swipe right or tap the pin button to see your pinned threads.`}
      variant={Platform.OS === "android" ? "plain" : undefined}
    />
  ) : v2ScopedProjectGroup !== null ? (
    <EmptyState
      title={gt`No threads in ${{ name: v2ScopedProjectGroup.title }}`}
      detail={gt`Choose another project or create a new task.`}
      variant={Platform.OS === "android" ? "plain" : undefined}
    />
  ) : selectedEnvironmentLabel ? (
    <EmptyState
      title={gt`No threads in ${{ name: selectedEnvironmentLabel }}`}
      detail={gt`Choose another environment or create a new task.`}
      variant={Platform.OS === "android" ? "plain" : undefined}
    />
  ) : (
    <EmptyState
      title={gt`No threads yet`}
      detail={gt`Create a task to start a new coding session.`}
      variant={Platform.OS === "android" ? "plain" : undefined}
    />
  );

  if (Platform.OS === "android" && threadListV2Items.length === 0) {
    return (
      <View className={containerClassName}>
        <ScreenContent flush={!pinnedOnly && !sidebarSurface} surface="screen">
          <View
            className="flex-1 items-center justify-center px-4"
            style={{ paddingBottom: insets.bottom }}
          >
            {v2ListEmpty}
          </View>
        </ScreenContent>
        {bottomNotice}
      </View>
    );
  }

  return (
    <View className={containerClassName}>
      <ScreenContent flush={!pinnedOnly && !sidebarSurface} surface="screen">
        <View
          ref={bindContainer}
          className={cn("flex-1", Platform.OS !== "android" && contentBackground)}
        >
          <SwipeableScrollGateProvider enabled={pinnedGate.swipeEnabled}>
            {pinnedStart >= 0 ? (
              <View style={{ maxHeight: "40%" }}>
                {renderV2Item({ item: threadListV2Items[pinnedStart]! })}
                {pinnedEnd > pinnedStart + 1 ? (
                  <ScrollView
                    ref={pinScroll}
                    {...pinnedGate.scrollGateHandlers}
                    style={{ flexShrink: 1, flexGrow: 0 }}
                    testID="pinned-thread-scroll"
                  >
                    {pinnedRows.map((item) => (
                      <View
                        key={item.key}
                        onLayout={(event) => {
                          pinOffsets.current.set(item.key, event.nativeEvent.layout.y);
                        }}
                      >
                        {renderV2Item({ item })}
                      </View>
                    ))}
                  </ScrollView>
                ) : null}
              </View>
            ) : null}
          </SwipeableScrollGateProvider>
          <SwipeableScrollGateProvider enabled={swipeEnabled} activation={swipeRowActivation}>
            <GestureDetector gesture={homeScrollGesture}>
              <AnimatedLegendList
                itemLayoutAnimation={THREAD_LIST_ROW_LAYOUT}
                ref={listRef}
                onLayout={shelfAnchor.sync}
                onLoad={() => {
                  settleLaunchSplashHomeRows();
                  shelfAnchor.sync();
                  activateVisibleRows(homeListItems);
                }}
                onTouchStart={(event) => trackListTouches(event, true)}
                onTouchEnd={(event) => trackListTouches(event, false)}
                onTouchCancel={(event) => trackListTouches(event, false)}
                renderScrollComponent={Platform.OS === "ios" ? renderHomeScrollView : undefined}
                data={homeListItems}
                renderItem={renderV2Item}
                keyExtractor={v2KeyExtractor}
                getItemType={(item) =>
                  item.type === "v2-thread" ? `v2-thread:${item.item.variant}` : item.type
                }
                itemsAreEqual={homeItemsAreEqual}
                estimatedItemSize={ESTIMATED_THREAD_LIST_V2_ROW_HEIGHT}
                drawDistance={THREAD_LIST_V2_DRAW_DISTANCE}
                maintainVisibleContentPosition={maintainVisibleContentPosition}
                recycleItems
                extraData={v2ExtraData}
                ListHeaderComponent={v2ListHeader}
                // Lifted above the rows so an iOS filter menu's dismissal morph is not covered.
                ListHeaderComponentStyle={{ zIndex: 1 }}
                ListFooterComponent={
                  settledShelfExpanded && threadListV2Layout.hiddenSettledCount > 0 ? (
                    <ThreadListV2ShowMoreRow
                      pane={sidebarSurface ? "sidebar" : "screen"}
                      hiddenCount={threadListV2Layout.hiddenSettledCount}
                      {...(olderSettledShelf.loading
                        ? { state: "loading" as const }
                        : olderSettledShelf.failed
                          ? { state: "failed" as const }
                          : {})}
                      onPress={() => showMoreOlderSettled(olderSettledShelf, showMoreSettled)}
                    />
                  ) : null
                }
                ListEmptyComponent={workingHeader ? null : v2ListEmpty}
                style={{ flex: 1 }}
                automaticallyAdjustsScrollIndicatorInsets={Platform.OS === "ios"}
                contentInsetAdjustmentBehavior="never"
                contentInset={Platform.OS === "ios" ? { top: contentTopInset } : undefined}
                initialScrollOffset={
                  initialScrollOffset > 0 ? initialScrollOffset - contentTopInset : undefined
                }
                showsVerticalScrollIndicator={false}
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                {...scrollGateHandlers}
                scrollEventThrottle={16}
                contentContainerStyle={{
                  paddingLeft:
                    (contentSideInsets?.left ?? 0) + (sidebarSurface ? 8 : 0) + androidListGutter,
                  paddingRight:
                    (contentSideInsets?.right ?? 0) + (sidebarSurface ? 8 : 0) + androidListGutter,
                  paddingBottom: listPaddingBottom,
                }}
              />
            </GestureDetector>
          </SwipeableScrollGateProvider>
          {workingHeader ? (
            <WorkingDrawer
              rows={drawerRows}
              visible={props.visible}
              bottom={bottomClearance}
              onHeightChange={setDrawerHeight}
              renderHeader={(expanded, onToggle) => (
                <ThreadListV2WorkingShelfHeader
                  dragHandle
                  count={workingHeader.count}
                  threads={workingHeader.threads}
                  stalledTurnFlagMinutesByEnvironmentId={stalledTurnFlagMinutesByEnvironmentId}
                  expanded={expanded}
                  onToggle={onToggle}
                />
              )}
              renderRow={(item, gesture) => renderV2Item({ item, gesture })}
            />
          ) : null}
        </View>
      </ScreenContent>
      {bottomNotice}
    </View>
  );
}
