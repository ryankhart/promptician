import { Platform } from "react-native";
import { useGT, useMessages } from "gt-react-native";
import { useAtomValue } from "@effect/atom-react";
import { AuthOrchestrationOperateScope, EnvironmentId } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";

import * as Dialog from "../../components/ui/Dialog";
import { serverEnvironment } from "../../state/server";
import { shellEnvironment } from "../../state/shell";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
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
  readonly title: string;
  readonly subtitle: string;
  readonly projectInfo?: {
    readonly projectTitle: string | null;
    readonly environmentLabel: string | null;
    readonly statusLabel: string | null;
  };
  readonly gitControls: ThreadGitControlsProps;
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
  const { layout, toggleAuxiliaryPane, startNewTask } = useAdaptiveWorkspaceLayout();
  const { panes } = useWorkspacePaneState();
  const gitMenu = useThreadGitMenuDefinition(props.gitControls);
  const terminalMenu = threadTerminalMenu(props.gitControls, m);
  const environmentId = EnvironmentId.make(String(props.gitControls.environmentId));
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(environmentId));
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
          Dialog.alert(gt`Open in ${{ editor: "Devin" }}`, String(Cause.squash(result.cause)));
        }
      },
    });
  }
  const toolMenus = [gitMenu, terminalMenu].filter((menu): menu is AppBarMenu => menu !== null);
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
      items: menu.items,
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
    ? overflowMenu(gt`More`, threadMenuItems)
    : collapseTools
      ? overflowMenu(gt`More`, [...tools, ...threadMenuItems])
      : [
          ...toolMenus,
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

  return (
    <AppBar
      title={props.title}
      androidProjectMenu={projectMenu}
      titleMarqueeKey={props.draft ? undefined : `${environmentId}:${props.gitControls.threadId}`}
      subtitle={props.subtitle}
      onBackToList={goBack}
      onCompose={props.draft ? undefined : startNewTask}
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
}
