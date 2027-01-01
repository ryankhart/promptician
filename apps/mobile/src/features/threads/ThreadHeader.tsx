import { useGT, useMessages } from "gt-react-native";
import { useAtomValue } from "@effect/atom-react";
import { useState } from "react";
import { Platform, View } from "react-native";
import { atomCommandFailureMessage } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  threadTitleSnoozes,
  threadTitleActions,
  threadTitleDeadline,
} from "@t3tools/client-runtime/state/thread-list";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import * as Dialog from "../../components/ui/Dialog";
import { serverEnvironment } from "../../state/server";
import { shellEnvironment } from "../../state/shell";
import {
  readEnvironmentScope,
  useEnvironmentScope,
  useEnvironmentScopeDenied,
} from "../../state/session";
import { useNowAfter } from "../../lib/clock";
import { useThreadListActions } from "../home/useThreadListActions";
import { CustomSnoozeSheet } from "./CustomSnoozeSheet";
import { useThreadListNow } from "./use-thread-list-now";
import { useAtomCommand } from "../../state/use-atom-command";
import { useNavigation } from "@react-navigation/native";
import { LEVEL_TINT, useHottestResourceStatsLevel } from "../resource-stats/ResourceStatsMeters";

import { AppBar } from "../../components/ui/AppBar";
import type { AppBarAction, AppBarMenu, AppBarMenuItem } from "../../components/ui/AppBar.types";
import type { AppSymbolName } from "../../components/ui/AppSymbol";
import {
  useAdaptiveWorkspaceLayout,
  useWorkspacePaneState,
} from "../layout/AdaptiveWorkspaceLayout";
import type { ThreadInspectorMode } from "./thread-inspector-navigation";
import { useWorkspaceBackNavigation } from "../layout/workspace/useAndroidWorkspaceNavigation";
import {
  threadTerminalMenu,
  useThreadGitMenuDefinition,
  type ThreadGitControlsProps,
} from "./ThreadGitControls";
import { useThreadServersMenu } from "./useThreadServersMenu";

function menuIcon(icon: AppSymbolName): string | undefined {
  return typeof icon === "string" ? icon : icon.android;
}

function overflowMenu(title: string, all: ReadonlyArray<AppBarMenuItem>): AppBarMenu[] {
  if (all.length === 0) return [];
  return [
    {
      title,
      icon: { ios: "ellipsis.circle", android: "more_vert" },
      separateBackground: false,
      items: all,
    },
  ];
}

export function ThreadHeader(props: {
  readonly thread?: EnvironmentThreadShell;
  readonly title: string;
  readonly subtitle: string;
  readonly projectInfo?: {
    readonly projectTitle: string | null;
    readonly environmentLabel: string | null;
    readonly statusLabel: string | null;
  };
  readonly subtitleAccent?: boolean;
  readonly gitControls: ThreadGitControlsProps;
  readonly activityMenu?: AppBarMenu | null;
  readonly onReturnToThread?: () => void;
  readonly draft?: boolean;
  readonly hasThreadCwd: boolean;
  readonly cwd: string | null;
  readonly inspectorMode: ThreadInspectorMode | null;
  readonly onOpenFilesInspector: () => void;
  /** One-tap settle for the open thread (phone). */
  readonly settle?: {
    readonly settled: boolean;
    readonly busy: boolean;
    readonly onPress: () => void;
  };
  /** The thread's own actions, in the order its thread-list row shows them. */
  readonly threadMenuItems?: ReadonlyArray<AppBarMenuItem>;
}) {
  const gt = useGT();
  const m = useMessages();
  const goBack = useWorkspaceBackNavigation();
  const { layout, toggleAuxiliaryPane } = useAdaptiveWorkspaceLayout();
  const { panes } = useWorkspacePaneState();
  const gitMenu = useThreadGitMenuDefinition(props.gitControls);
  const terminalMenu = threadTerminalMenu(props.gitControls, m);
  const environmentId = EnvironmentId.make(String(props.gitControls.environmentId));
  const serversMenu = useThreadServersMenu(
    {
      environmentId,
      threadId: ThreadId.make(props.gitControls.threadId),
    },
    terminalMenu !== null,
  );
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const denied = useEnvironmentScopeDenied(environmentId, AuthOrchestrationOperateScope);
  const thread = !denied && serverConfig ? props.thread : undefined;
  const triage = useThreadListActions();
  const [customFor, setCustomFor] = useState<string | null>(null);
  const listNow = useThreadListNow(thread ? [thread] : []);
  const gateNow = useNowAfter(threadTitleDeadline(thread ?? null));
  const now = new Date(Math.max(Date.parse(listNow), gateNow)).toISOString();
  const menu = thread && threadTitleActions(thread, now);
  const snoozeKey = thread && menu?.snooze ? `${environmentId}:${thread.id}` : null;
  if (customFor !== null && customFor !== snoozeKey) setCustomFor(null);
  const titleMenu: AppBarMenuItem[] = [];
  if (thread && menu && serverConfig) {
    const pin = menu.pin;
    titleMenu.push({
      id: pin,
      ...(pin === "pinThread"
        ? { title: gt({ context: "verb, thread action" })`Pin`, icon: "pin" }
        : { title: gt({ context: "verb, thread action" })`Unpin`, icon: "pin.slash" }),
      onPress: () => void triage[pin](thread),
    });
    if (snoozeKey) {
      const date = new Date(now);
      const choices = threadTitleSnoozes(date, serverConfig.settings.snoozePresets, m);
      titleMenu.push({
        id: `${snoozeKey}:${date.toDateString()}`,
        title: gt`Snooze until`,
        icon: "clock",
        items: [
          ...choices.map(({ pick, ...item }) => ({
            ...item,
            onPress: () => {
              const until = pick();
              if (until) void triage.snoozeThread(thread, until);
              else
                Dialog.alert(
                  gt`Could not snooze thread`,
                  gt`That snooze time has passed. Choose another time.`,
                );
            },
          })),
          {
            id: "custom",
            title: gt({ context: "custom snooze time" })`Custom…`,
            onPress: () => setCustomFor(snoozeKey),
          },
        ],
      });
    }
    const id = menu.primary;
    const settle = { title: gt({ context: "verb, thread action" })`Settle`, icon: "checkmark" };
    const action =
      id === "unsnoozeThread"
        ? { title: gt`Wake thread`, icon: "clock" }
        : id === "unsettleThread"
          ? {
              title: gt({ context: "verb, thread action" })`Un-settle`,
              icon: "arrow.uturn.backward",
            }
          : settle;
    titleMenu.push({ id, ...action, onPress: () => void triage[id](thread) });
    if (menu.settleSnoozed) {
      titleMenu.push({
        id: "settleThread",
        ...settle,
        onPress: () => void triage.settleThread(thread),
      });
    }
  }
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor, { reportFailure: false });
  const filesVisible = props.inspectorMode === "files" && panes.auxiliaryPaneVisible;
  const navigation = useNavigation();
  const hottestLevel = useHottestResourceStatsLevel(environmentId);
  // Keep Settle in place while the first sample loads or the machine reconnects.
  const resourceStatsAction: AppBarAction = {
    accessibilityLabel: gt`Machine load`,
    icon: "gauge.medium",
    disabled: hottestLevel === null,
    tintColorClassName: hottestLevel === null ? undefined : LEVEL_TINT[hottestLevel],
    separateBackground: false,
    onPress: () => navigation.navigate("ThreadResourceStats", { environmentId }),
  };
  const settleAction: AppBarAction[] = props.settle
    ? [
        {
          accessibilityLabel: props.settle.settled ? gt`Un-settle` : gt`Settle`,
          // Filled once settled; Android's plain "checkmark.circle.fill" maps to the outline.
          icon: props.settle.settled
            ? { ios: "checkmark.circle.fill", android: "check_circle" }
            : "checkmark.circle",
          selected: props.settle.settled,
          disabled: props.settle.busy,
          separateBackground: false,
          onPress: props.settle.onPress,
        },
      ]
    : [];
  const fileActions: AppBarAction[] = props.hasThreadCwd
    ? [
        {
          accessibilityLabel: filesVisible ? gt`Close files` : gt`Open files`,
          icon: "folder",
          selected: filesVisible,
          disabled: !props.gitControls.canOpenFiles,
          separateBackground: false,
          onPress: filesVisible ? toggleAuxiliaryPane : props.onOpenFilesInspector,
        },
      ]
    : [];
  const devinActions: typeof settleAction = [];
  if (props.cwd && serverConfig?.availableEditors.includes("devin")) {
    devinActions.push({
      accessibilityLabel: gt`Open in ${{ editor: "Devin" }}`,
      icon: "desktopcomputer",
      subtitle: serverConfig.environment.label,
      overflowOnly: true,
      disabled: !canOperate,
      onPress: async () => {
        if (!props.cwd || !readEnvironmentScope(environmentId, AuthOrchestrationOperateScope))
          return;
        const result = await openInEditor({
          environmentId,
          input: { cwd: props.cwd, editor: "devin" },
        });
        if (AsyncResult.isFailure(result)) {
          Dialog.alert(gt`Open in ${{ editor: "Devin" }}`, atomCommandFailureMessage(result, m));
        }
      },
    });
  }
  const toolMenus = [gitMenu, terminalMenu].filter((menu): menu is AppBarMenu => menu !== null);
  const activityItems = props.activityMenu?.items ?? [];
  const threadMenu =
    gitMenu && props.activityMenu
      ? { ...gitMenu, items: [...activityItems, ...gitMenu.items] }
      : (gitMenu ?? props.activityMenu);
  const threadMenuItems = props.threadMenuItems ?? [];
  const collapseTools = layout.variant === "compact";
  const project =
    Platform.OS === "android" && collapseTools && !layout.usesSplitView
      ? props.projectInfo
      : undefined;
  const actions = project
    ? [resourceStatsAction, ...settleAction]
    : collapseTools
      ? [...settleAction, ...devinActions, resourceStatsAction]
      : [...settleAction, ...fileActions, ...devinActions, resourceStatsAction];
  const status = props.gitControls.gitStatus;
  const push = status?.pushDestination;
  const destination: AppBarMenuItem[] = [];
  if (push && push.branch === status?.refName) {
    const label =
      push.visibility === "public"
        ? gt`Public`
        : push.visibility === "private"
          ? gt`Private`
          : push.visibility === "internal"
            ? gt`Internal`
            : gt`Unknown`;
    destination.push({
      id: "push-destination",
      title: label + " · " + (push.repository ?? push.remote),
      subtitle: gt`Push to ${{ remote: push.remote }}`,
      disabled: true,
      onPress: () => {},
    });
  }
  const terminalWithServers =
    terminalMenu && serversMenu
      ? { ...terminalMenu, items: [...terminalMenu.items, serversMenu] }
      : terminalMenu;
  const tools: AppBarMenuItem[] = [
    ...destination,
    ...fileActions.map((action) => ({
      id: "open-files",
      title: filesVisible ? action.accessibilityLabel : gt`Files`,
      icon: menuIcon(action.icon),
      selected: action.selected,
      disabled: action.disabled,
      onPress: action.onPress,
    })),
    ...toolMenus.map((menu) => ({
      id: "submenu:" + menu.title,
      title: menu.title,
      icon: menuIcon(menu.icon),
      items: menu === terminalMenu && terminalWithServers ? terminalWithServers.items : menu.items,
    })),
  ];
  const projectMenu = project
    ? {
        title: project.projectTitle ?? gt`No project`,
        status: project.statusLabel,
        items: [
          {
            id: "thread-project-machine",
            title:
              project.environmentLabel ||
              serverConfig?.environment.label ||
              resourceStatsAction.accessibilityLabel,
            subtitle: resourceStatsAction.accessibilityLabel,
            icon: "desktopcomputer",
            disabled: resourceStatsAction.disabled,
            onPress: resourceStatsAction.onPress,
          },
          ...tools,
          ...devinActions.map((action) => ({
            id: "open-devin",
            title: action.accessibilityLabel,
            icon: menuIcon(action.icon),
            disabled: action.disabled,
            onPress: action.onPress,
          })),
        ],
      }
    : undefined;
  const menus = project
    ? overflowMenu(gt`More`, [...activityItems, ...threadMenuItems])
    : collapseTools
      ? overflowMenu(gt`More`, [...activityItems, ...tools, ...threadMenuItems])
      : [
          ...[threadMenu, terminalWithServers].filter((menu): menu is AppBarMenu => menu != null),
          ...(destination.length > 0 || threadMenuItems.length > 0
            ? [
                {
                  title: gt`Actions`,
                  icon: { ios: "ellipsis.circle", android: "more_vert" } as const,
                  separateBackground: false,
                  items: [...destination, ...threadMenuItems],
                },
              ]
            : []),
        ];

  const bar = (
    <AppBar
      title={props.title}
      androidProjectMenu={projectMenu}
      titleMarqueeKey={props.draft ? undefined : `${environmentId}:${props.gitControls.threadId}`}
      // Custom build: Android keeps its project title tap; Settle and Snooze live in the ⋮ menu.
      titleMenu={
        Platform.OS === "android"
          ? undefined
          : { items: titleMenu, paneWidth: panes.contentPaneWidth }
      }
      subtitle={props.subtitle}
      subtitleAccent={props.subtitleAccent}
      onBackToList={goBack}
      backInSplitView={
        props.onReturnToThread
          ? {
              accessibilityLabel: gt`Return to chat`,
              icon: "chevron.left",
              onPress: props.onReturnToThread,
            }
          : undefined
      }
      actions={actions}
      menus={menus}
      hideBottomBorder
    />
  );
  if (!thread || !customFor || customFor !== snoozeKey) return bar;
  return (
    <>
      {bar}
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1 }}>
        <CustomSnoozeSheet
          onClose={() => setCustomFor(null)}
          onSnooze={(until) => void triage.snoozeThread(thread, until)}
        />
      </View>
    </>
  );
}
