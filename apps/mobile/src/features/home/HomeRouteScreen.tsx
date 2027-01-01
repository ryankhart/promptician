import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { ProjectFavicon } from "../../components/ProjectFavicon";
import { uuidv4 } from "../../lib/uuid";
import { use, useEffect } from "react";
import { NativePrimaryColumnContext } from "../../native/v5-workspace-context";
import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { Platform, View } from "react-native";
import { useGT, useMessages } from "gt-react-native";
import { useAtomValue } from "@effect/atom-react";

import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { pickableProjectGroups } from "@t3tools/client-runtime/state/project-grouping";
import {
  enterThreadSelection,
  exitThreadSelection,
  IDLE_THREAD_SELECTION,
  type ThreadSelectionState,
} from "@t3tools/client-runtime/state/thread-selection";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useRememberThreadSearch } from "./useThreadSearchHistory";

import { useProjects } from "../../state/entities";
import { readNewThreadProject } from "../../state/new-thread-project";
import { threadListEnvironmentsAtom } from "../../state/presentation";
import { useQueuedThreadKeys } from "../../state/use-thread-outbox";
import {
  countPinnedThreadsNeedingAttention,
  getThreadListOrderedSection,
} from "@t3tools/client-runtime/state/thread-list";
import {
  PinnedChipStrip,
  ThreadListBoxes,
  ThreadListTabs,
  useThreadListLayoutPreferences,
} from "./ThreadListLayouts";
import { useThreadListNow } from "../threads/use-thread-list-now";
import {
  searchThreadShellsAtom,
  steadyNavigationThreadShellsAtom,
  useThreadListOnScreen,
} from "../../state/threads";
import { useLaunchingThreads, usePendingNewTasks } from "../../state/use-pending-new-tasks";
import { useWorkspaceState } from "../../state/workspace";
import {
  useAdaptiveWorkspaceLayout,
  useWorkspacePaneState,
} from "../layout/AdaptiveWorkspaceLayout";
import { reviewPrompt } from "../app-store/reviewPrompt";
import { HomeScreen } from "./HomeScreen";
import {
  PinnedThreadsDrawerContent,
  PinnedThreadsSwipeArea,
  usePinnedThreadsDrawer,
} from "./PinnedThreadsDrawer";
import { useHomeListOptions } from "./home-list-options";
import { useNeedsYouAppBar } from "./useNeedsYouAppBar";
import {
  runWhenHomeCovered,
  useAtomValueWhileVisible,
  useHomeRouteVisible,
} from "./home-route-visibility";
import {
  buildHomeProjectScopes,
  resolveHomeProjectFilterScope,
  sortHomeProjectScopes,
} from "./homeThreadList";
import { usePendingTaskListActions } from "./usePendingTaskListActions";
import { useThreadListActions } from "./useThreadListActions";
import {
  useWorkspaceTabControls,
  useWorkspaceTabsSelector,
} from "../layout/workspace/WorkspaceTabsContext";
import { openSettings } from "../settings/settings-navigation";
import { useSelectWorkspaceTab } from "../layout/workspace/useSelectWorkspaceTab";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { WorkspaceListEmptyDetail } from "../layout/workspace/WorkspaceListEmptyDetail";
import { WorkspaceListHeader } from "../layout/workspace/WorkspaceListHeader";
import { buildHomeListFilterMenuItems, homeListFilterEnvironments } from "./home-list-filter-menu";

const NO_PENDING_TASKS: ReturnType<typeof usePendingNewTasks> = [];
const NOOP_SELECTION_CHANGE = () => {};

export function HomeRouteScreen() {
  const gt = useGT();
  const pinnedDrawer = usePinnedThreadsDrawer();
  const m = useMessages();
  const nativePrimaryColumn = use(NativePrimaryColumnContext);
  const { layout, setPrimarySidebarSearchQuery, startNewTask } = useAdaptiveWorkspaceLayout();
  const { primarySidebarSearchQuery } = useWorkspacePaneState();
  const selectDetail = useSelectWorkspaceDetail();
  const projects = useProjects();
  // Stop rebuilding the streaming thread list while Thread covers Home.
  const visible = useHomeRouteVisible();
  // Split views keep the thread open beside the list, so nothing marks the end of reading it.
  const listAlone = visible && !layout.usesSplitView;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the store for its rating sheet when a finished thread closes, and drops the ask if the list is covered first
  useEffect(() => (listAlone ? reviewPrompt.threadListShown() : undefined), [listAlone]);
  const threadsTab = useWorkspaceTabsSelector((state) => state.tabs.threads);
  const [localSearchQuery, setLocalSearchQuery] = useState("");
  const [androidSearchActive, setAndroidSearchActive] = useState(false);
  const searchQuery =
    Platform.OS === "android" ? primarySidebarSearchQuery : (threadsTab?.query ?? localSearchQuery);
  const searchActive =
    Platform.OS === "android" ? androidSearchActive : threadsTab?.searchMode === "active";
  // From the query, not its setters, which the native search bar and recents bypass. Results
  // read live rows, so the held list is off screen and catches up meanwhile.
  const searching = searchQuery.trim().length > 0;
  useThreadListOnScreen(
    visible && !searching && (!layout.usesSplitView || Boolean(nativePrimaryColumn)),
  );
  const threads = useLaunchingThreads(
    useAtomValueWhileVisible(
      searching ? searchThreadShellsAtom : steadyNavigationThreadShellsAtom,
      visible,
    ),
  );
  const { environments: workspaceEnvironments, state: catalogState } = useWorkspaceState();
  const navigation = useNavigation();
  const selectTab = useSelectWorkspaceTab();
  const workspace = useWorkspaceTabControls();
  const [selection, setSelection] = useState<ThreadSelectionState>(IDLE_THREAD_SELECTION);
  const [hasSelectableThreads, setHasSelectableThreads] = useState(false);
  const setSearchQuery = (query: string) => {
    if (Platform.OS === "android") setPrimarySidebarSearchQuery(query);
    else if (workspace) workspace.dispatch({ type: "query", query, tab: "threads" });
    else setLocalSearchQuery(query);
  };
  const rememberQuery = useRememberThreadSearch();
  // Split layouts keep the query; only the stacked layout opens the thread over the list.
  // Android's search field keeps its own open state, which a cleared query would leave open.
  const clearsSearchOnOpen = Platform.OS !== "android" && !layout.usesSplitView;
  const selectThreadRoute = (params: ReactNavigation.RootParamList["Thread"]) => {
    rememberQuery(searchQuery);
    if (searchQuery !== "" && clearsSearchOnOpen && workspace)
      runWhenHomeCovered(() => workspace.cancelSearch("threads"));
    selectDetail({ name: "Thread", params });
  };
  const handleSelectThread = (thread: EnvironmentThreadShell) =>
    selectThreadRoute({ environmentId: String(thread.environmentId), threadId: String(thread.id) });
  const handleNewThreadOnBranch = (thread: EnvironmentThreadShell) => {
    selectThreadRoute({
      draft: {
        requestId: uuidv4(),
        environmentId: String(thread.environmentId),
        projectId: String(thread.projectId),
        branch: thread.branch,
        worktreePath: thread.worktreePath,
      },
    });
  };

  const threadListActions = useThreadListActions();
  const {
    archiveThread,
    confirmDeleteThread,
    settleThread,
    snoozeThread,
    unsnoozeThread,
    pinThread,
    unpinThread,
    setThreadAutoSettle,
    renameThread,
    regenerateThreadTitle,
    unsettleThread,
  } = threadListActions;
  const pendingTasks = usePendingNewTasks();
  const { openPendingTask, confirmDeletePendingTask } =
    usePendingTaskListActions(selectThreadRoute);
  const machines = useAtomValue(
    threadListEnvironmentsAtom,
    (state) => state.machineByEnvironmentId,
  );
  const environments = homeListFilterEnvironments(workspaceEnvironments, machines);
  const availableEnvironmentIds = useMemo(
    () => new Set(environments.map((environment) => environment.environmentId)),
    [environments],
  );
  const {
    options: listOptions,
    setSelectedEnvironmentId,
    setSelectedProjectKey,
  } = useHomeListOptions(availableEnvironmentIds);
  const selectedEnvironmentId = listOptions.selectedEnvironmentId;
  const projectScopes = useMemo(
    () =>
      buildHomeProjectScopes(
        {
          projects,
          environmentId: selectedEnvironmentId,
          projectGroupingMode: listOptions.projectGroupingMode,
        },
        m,
      ),
    [listOptions.projectGroupingMode, projects, selectedEnvironmentId, m],
  );
  const projectFilterOptions = useMemo(
    () =>
      pickableProjectGroups(
        sortHomeProjectScopes({
          scopes: projectScopes,
          threads,
          pendingTasks: [],
          projectSortOrder: "updated_at",
        }),
      ).map((scope) => ({
        key: scope.key,
        label: scope.title,
        renderIcon: () => {
          const project = scope.representative;
          return (
            <ProjectFavicon
              environmentId={project.environmentId}
              faviconPath={project.faviconPath}
              projectIcon={project.projectIcon}
              size={22}
              projectTitle={project.title}
              workspaceRoot={project.workspaceRoot}
              fallbackProjects={groupIconFallbacks(scope.projects, project)}
            />
          );
        },
      })),
    [projectScopes, threads],
  );
  const selectedProjectScope = resolveHomeProjectFilterScope(projectScopes, projects, listOptions);
  const selectedProjectKey = selectedProjectScope?.key ?? null;
  const now = useThreadListNow(threads);
  const { settlementEnvironmentIds, snoozeEnvironmentIds } = useAtomValue(
    threadListEnvironmentsAtom,
  );
  const queuedThreadKeys = useQueuedThreadKeys();
  const layoutPreferences = useThreadListLayoutPreferences();
  // Layouts apply where pinned threads would otherwise go to the drawer: Android phones.
  const listLayout = pinnedDrawer ? layoutPreferences.layout : null;
  const usesPinnedDrawer = listLayout === "drawer";
  const scopedProjectKeys = selectedProjectScope
    ? new Set(
        selectedProjectScope.projectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
      )
    : null;
  const inScope = (thread: (typeof threads)[number]) =>
    (selectedEnvironmentId === null || thread.environmentId === selectedEnvironmentId) &&
    (scopedProjectKeys === null ||
      scopedProjectKeys.has(`${thread.environmentId}:${thread.projectId}`));
  const needsSectionLists = listLayout === "chips" || listLayout === "tabs";
  const scopedPinnedThreads = needsSectionLists
    ? getThreadListOrderedSection({
        threads,
        section: "pinned",
        now,
        queuedThreadKeys,
      }).filter(inScope)
    : [];
  const scopedActiveCount =
    listLayout === "tabs"
      ? getThreadListOrderedSection({
          threads,
          section: "active",
          now,
          queuedThreadKeys,
        }).filter(inScope).length
      : 0;
  const pinnedAttentionCount = pinnedDrawer
    ? countPinnedThreadsNeedingAttention({
        threads,
        environmentId: selectedEnvironmentId,
        projectRefs: selectedProjectScope?.projectRefs ?? null,
        now,
        queuedThreadKeys,
      })
    : 0;
  // Custom build: the Needs you button lists waiting threads from every project and connection.
  const needsYou = useNeedsYouAppBar({
    threads,
    now,
    hasConnections: catalogState.hasConnections,
    settlementEnvironmentIds,
    snoozeEnvironmentIds,
    onOpenThread: handleSelectThread,
  });

  const selectionResetKey = `${selectedEnvironmentId ?? "all"}:${selectedProjectKey ?? "all"}:${searchQuery.trim()}`;
  const [lastSelectionResetKey, setLastSelectionResetKey] = useState(selectionResetKey);
  const resetSelection = lastSelectionResetKey !== selectionResetKey;
  if (resetSelection) {
    setLastSelectionResetKey(selectionResetKey);
  }
  const effectiveSelection =
    (resetSelection || !visible) && selection.active ? exitThreadSelection() : selection;
  if (effectiveSelection !== selection) {
    setSelection(effectiveSelection);
  }

  const homeScreenProps = {
    bulkActions: threadListActions,
    catalogState,
    environments,
    onAddConnection: () => openSettings(navigation, "SettingsEnvironmentNew"),
    onArchiveThread: archiveThread,
    onDeleteThread: confirmDeleteThread,
    onSettleThread: settleThread,
    onSnoozeThread: snoozeThread,
    onUnsnoozeThread: unsnoozeThread,
    onUnsettleThread: unsettleThread,
    onPinThread: pinThread,
    onUnpinThread: unpinThread,
    onSetThreadAutoSettle: setThreadAutoSettle,
    onRenameThread: renameThread,
    onRegenerateThreadTitle: regenerateThreadTitle,
    onEnvironmentChange: setSelectedEnvironmentId,
    onProjectChange: setSelectedProjectKey,
    onOpenSettings: () => selectTab("settings"),
    onOpenThread: selectThreadRoute,
    onSearchQueryChange: setSearchQuery,
    onSelectThread: handleSelectThread,
    onSelectPendingTask: openPendingTask,
    onDeletePendingTask: confirmDeletePendingTask,
    onNewThreadOnBranch: handleNewThreadOnBranch,
    onNewThreadInGroup: (group: ThreadGroup, projectRef: ScopedProjectRef) =>
      selectThreadRoute({
        draft: {
          requestId: uuidv4(),
          environmentId: String(projectRef.environmentId),
          projectId: String(projectRef.projectId),
          group,
        },
      }),
    onNewThreadInProject: (folderProject: EnvironmentProject) => {
      const project = readNewThreadProject(folderProject);
      selectThreadRoute({
        draft: {
          requestId: uuidv4(),
          environmentId: String(project.environmentId),
          projectId: String(project.id),
          title: project.title,
        },
      });
    },
    onStartNewTask: startNewTask,
    pendingTasks,
    projectGroupingMode: listOptions.projectGroupingMode,
    projects,
    projectSortOrder: listOptions.projectSortOrder,
    searchActive,
    searchQuery,
    selectedEnvironmentId,
    selectedProjectKey,
    threads,
    visible,
  };

  if (layout.usesSplitView && !nativePrimaryColumn) {
    return (
      <WorkspaceListEmptyDetail
        hasConnections={catalogState.hasConnections}
        onAddConnection={() => openSettings(navigation, "SettingsEnvironmentNew")}
        onStartNewTask={startNewTask}
      />
    );
  }

  return (
    <>
      <WorkspaceListHeader
        accessibilityLabel={gt`T3 Code, Threads`}
        onOpenEnvironments={() => openSettings(navigation, "SettingsEnvironments")}
        pinnedThreads={
          pinnedDrawer && usesPinnedDrawer
            ? {
                accessibilityLabel:
                  pinnedAttentionCount > 0
                    ? gt`Pinned threads, ${{ count: pinnedAttentionCount }} unread`
                    : gt`Pinned threads`,
                onPress: pinnedDrawer.open,
                badgeCount: pinnedAttentionCount,
              }
            : undefined
        }
        needsYou={needsYou}
        search={{
          value: searchQuery,
          onChangeText: setSearchQuery,
          onActiveChange: setAndroidSearchActive,
          placeholder: gt({ context: "search field placeholder" })`Search`,
          accessibilityLabel: gt`Search threads`,
        }}
        filter={{
          customized: selectedEnvironmentId !== null || selectedProjectKey !== null,
          onClear:
            selectedEnvironmentId !== null || selectedProjectKey !== null
              ? () => {
                  setSelectedEnvironmentId(null);
                  setSelectedProjectKey(null);
                }
              : undefined,
          items: buildHomeListFilterMenuItems(
            {
              environments,
              projects: projectFilterOptions,
              selectedEnvironmentId,
              selectedProjectKey,
              onEnvironmentChange: setSelectedEnvironmentId,
              onProjectChange: setSelectedProjectKey,
              ...(hasSelectableThreads && !effectiveSelection.active
                ? { onSelectThreads: () => setSelection(enterThreadSelection()) }
                : {}),
            },
            m,
          ),
        }}
      />

      {listLayout === null || usesPinnedDrawer || searchQuery.trim().length > 0 ? (
        <PinnedThreadsSwipeArea>
          <HomeScreen
            {...homeScreenProps}
            onSelectionChange={setSelection}
            onHasSelectableThreadsChange={setHasSelectableThreads}
            pinnedSection={usesPinnedDrawer ? "exclude" : "include"}
            selection={effectiveSelection}
          />
        </PinnedThreadsSwipeArea>
      ) : listLayout === "list" || listLayout === "clear" ? (
        <HomeScreen
          {...homeScreenProps}
          onSelectionChange={setSelection}
          onHasSelectableThreadsChange={setHasSelectableThreads}
          pinnedSection="include"
          selection={effectiveSelection}
          {...(listLayout === "clear"
            ? {
                pinnedBand: {
                  expanded: layoutPreferences.clearPinned !== "collapsed",
                  attentionCount: pinnedAttentionCount,
                },
                onTogglePinnedBand: () =>
                  void layoutPreferences.save({
                    threadListClearPinned:
                      layoutPreferences.clearPinned === "collapsed" ? "limited" : "collapsed",
                  }),
              }
            : {})}
        />
      ) : listLayout === "chips" ? (
        <View className="flex-1">
          <PinnedChipStrip
            threads={scopedPinnedThreads}
            lines={layoutPreferences.chipLines}
            onOpen={handleSelectThread}
          />
          <HomeScreen
            {...homeScreenProps}
            onSelectionChange={setSelection}
            onHasSelectableThreadsChange={setHasSelectableThreads}
            pinnedSection="exclude"
            selection={effectiveSelection}
          />
        </View>
      ) : listLayout === "tabs" ? (
        <View className="flex-1">
          <ThreadListTabs
            tab={layoutPreferences.tab}
            onTabChange={(tab) => void layoutPreferences.save({ threadListTab: tab })}
            pinnedCount={scopedPinnedThreads.length}
            pinnedAttention={pinnedAttentionCount}
            threadCount={scopedActiveCount}
          />
          <HomeScreen
            {...homeScreenProps}
            {...(layoutPreferences.tab === "threads" ? {} : { pendingTasks: NO_PENDING_TASKS })}
            onSelectionChange={setSelection}
            onHasSelectableThreadsChange={setHasSelectableThreads}
            pinnedSection={
              layoutPreferences.tab === "pinned"
                ? "only"
                : layoutPreferences.tab === "shelves"
                  ? "shelves"
                  : "active"
            }
            selection={effectiveSelection}
          />
        </View>
      ) : (
        <ThreadListBoxes
          sizes={layoutPreferences.boxSizes}
          onSizesChange={(sizes) => void layoutPreferences.save({ threadListBoxSizes: sizes })}
          pinned={
            layoutPreferences.boxesShowPinned ? (
              <HomeScreen
                {...homeScreenProps}
                embedded
                onSelectionChange={NOOP_SELECTION_CHANGE}
                pinnedSection="only"
                pendingTasks={NO_PENDING_TASKS}
                searchActive={false}
                selection={IDLE_THREAD_SELECTION}
              />
            ) : null
          }
          main={
            <HomeScreen
              {...homeScreenProps}
              embedded={layoutPreferences.boxesShowTray}
              onSelectionChange={setSelection}
              onHasSelectableThreadsChange={setHasSelectableThreads}
              pinnedSection="active"
              selection={effectiveSelection}
            />
          }
          tray={
            layoutPreferences.boxesShowTray ? (
              <HomeScreen
                {...homeScreenProps}
                onSelectionChange={NOOP_SELECTION_CHANGE}
                pinnedSection="shelves"
                pendingTasks={NO_PENDING_TASKS}
                searchActive={false}
                selection={IDLE_THREAD_SELECTION}
              />
            ) : null
          }
        />
      )}
      <PinnedThreadsDrawerContent>
        {pinnedDrawer?.shown ? (
          <HomeScreen
            {...homeScreenProps}
            onSelectionChange={NOOP_SELECTION_CHANGE}
            pinnedSection="only"
            pendingTasks={NO_PENDING_TASKS}
            searchActive={false}
            searchQuery=""
            selection={IDLE_THREAD_SELECTION}
            visible
          />
        ) : null}
      </PinnedThreadsDrawerContent>
    </>
  );
}
