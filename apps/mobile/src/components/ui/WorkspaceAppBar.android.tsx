import { useGT } from "gt-react-native";
import {
  Badge,
  BadgedBox,
  Box,
  Icon,
  IconButton,
  RNHostView,
  Text as NativeText,
} from "@expo/ui/jetpack-compose";
import { clip, semantics, Shapes, size } from "@expo/ui/jetpack-compose/modifiers";
import type { MenuAction } from "@react-native-menu/menu";
import {
  createContext,
  use,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Pressable, View } from "react-native";

import { NativeWorkspaceTabActivityContext } from "../../native/v5-workspace-context";
import type { AppBarMenu, AppBarNeedsYou } from "./AppBar.types";
import { AndroidAnchoredMenu } from "./AndroidAnchoredMenu.android";
import { AndroidHeaderIconButton } from "./AndroidScreenHeader.android";
import { AppText } from "./AppText";
import { NativeAppBar } from "./NativeAppBar.android";
import { useControlTheme } from "./useControlTheme";
import { useToolbarLayout } from "./useToolbarLayout";

const SEARCH_ICON = require("../../../assets/icons/search.xml");
const FILTER_ICON = require("../../../assets/icons/filter.xml");
const FILTER_FILLED_ICON = require("../../../assets/icons/filter-filled.xml");
const PIN_ICON = require("../../../assets/icons/pin.xml");
const INBOX_ICON = require("../../../assets/icons/inbox.xml");
// Material TopAppBar: 48dp icon buttons, the last one 4dp from the end.
const ACTION_SIZE = 48;
const ACTION_END_INSET = 4;

export interface WorkspaceAppBarProps {
  readonly title: string;
  readonly titleContent?: ReactNode;
  /** Opens the pinned threads sidebar; drawn before the title. */
  readonly pinnedThreads?: {
    readonly accessibilityLabel: string;
    readonly onPress: () => void;
    /** Pinned threads that need attention; the badge hides at 0. */
    readonly badgeCount: number;
  };
  /** Custom build: the Needs you button before search, listing every thread waiting on the user. */
  readonly needsYou?: AppBarNeedsYou;
  readonly search?: {
    readonly accessibilityLabel: string;
    readonly active: boolean;
    readonly field: ReactNode;
    readonly onOpen: () => void;
    readonly onClose: () => void;
  };
  /** Stays trailing while searching, so it never moves and still narrows the results. */
  readonly filter?: {
    readonly accessibilityLabel: string;
    readonly customized: boolean;
    readonly actions: MenuAction[];
    readonly onSelect: (id: string) => void;
    readonly wideMenu?: AppBarMenu["wideMenu"];
  };
}

function createWorkspaceAppBarStore() {
  let owner: object | null = null;
  let content: WorkspaceAppBarProps | null = null;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => content,
    set: (nextOwner: object, next: WorkspaceAppBarProps) => {
      owner = nextOwner;
      content = next;
      emit();
    },
    clear: (previousOwner: object) => {
      if (owner !== previousOwner) return;
      owner = null;
      content = null;
      emit();
    },
  };
}

const WorkspaceAppBarStoreContext = createContext<ReturnType<
  typeof createWorkspaceAppBarStore
> | null>(null);

/**
 * Hosts one app bar above a set of workspace tab panes, so a tab switch swaps the bar's contents
 * instead of mounting a Compose bar per pane. The shown tab projects its contents into it.
 */
export function WorkspaceAppBarScope(props: {
  readonly children: ReactNode;
  /** Off, panes draw their own bars; the children keep their place so toggling keeps their state. */
  readonly enabled?: boolean;
}) {
  const [store] = useState(createWorkspaceAppBarStore);
  const enabled = props.enabled ?? true;
  return (
    <WorkspaceAppBarStoreContext value={enabled ? store : null}>
      {enabled ? <WorkspaceAppBarHost /> : null}
      {props.children}
    </WorkspaceAppBarStoreContext>
  );
}

function WorkspaceAppBarHost() {
  const store = use(WorkspaceAppBarStoreContext)!;
  const content = useSyncExternalStore(store.subscribe, store.get, store.get);
  return <WorkspaceAppBarView {...(content ?? { title: "" })} />;
}

export function useHasWorkspaceAppBar() {
  return use(WorkspaceAppBarStoreContext) !== null;
}

/** Shows a tab's header in the enclosing scope's bar, or inline outside one. */
export function WorkspaceAppBar(props: WorkspaceAppBarProps) {
  const store = use(WorkspaceAppBarStoreContext);
  const [owner] = useState(() => ({}));
  // A retained tab stays mounted while hidden and still re-renders, so only the shown tab writes.
  const tabActive = use(NativeWorkspaceTabActivityContext)?.active ?? true;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- projects this tab's header into the out-of-tree workspace bar after every commit
  useLayoutEffect(() => {
    if (tabActive) store?.set(owner, props);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the workspace bar when this tab hides or unmounts
  useLayoutEffect(
    () => (store && tabActive ? () => store.clear(owner) : undefined),
    [store, owner, tabActive],
  );
  return store ? null : <WorkspaceAppBarView {...props} />;
}

/**
 * Every tab draws the same bar, so a switch only changes its contents. The actions are Compose nodes
 * and the title host keeps one height: React Native content hosted in Compose lags Compose's layout
 * by a frame whenever its size changes, which showed as the filter jumping between tabs.
 */
function WorkspaceAppBarView(props: WorkspaceAppBarProps) {
  const gt = useGT();
  const { search, filter, pinnedThreads, needsYou } = props;
  const searching = search?.active === true;
  const { colors } = useControlTheme();
  const tint = colors["--color-header-foreground"];
  const badgeCount = pinnedThreads?.badgeCount ?? 0;
  const badgeLabel = badgeCount > 99 ? "99+" : String(badgeCount);
  // The badge stays in the tree and turns transparent at 0, for the same reason as the slot.
  const badge =
    pinnedThreads && badgeCount > 0
      ? { container: colors["--color-primary"], content: colors["--color-primary-foreground"] }
      : { container: "transparent", content: "transparent" };
  const needsYouCount = needsYou?.badgeCount ?? 0;
  const needsYouBadge =
    needsYou && needsYouCount > 0
      ? { container: colors["--color-primary"], content: colors["--color-primary-foreground"] }
      : { container: "transparent", content: "transparent" };
  const { height, paddingTop, paddingBottom } = useToolbarLayout();
  const filterMenu = filter ? (
    <AndroidAnchoredMenu
      actions={filter.actions}
      wideMenu={filter.wideMenu}
      onPressAction={({ nativeEvent }) => filter.onSelect(nativeEvent.event)}
    >
      {(open) =>
        searching ? (
          <AndroidHeaderIconButton
            accessibilityLabel={filter.accessibilityLabel}
            icon={
              filter.customized
                ? "line.3.horizontal.decrease.circle.fill"
                : "line.3.horizontal.decrease.circle"
            }
            onPress={open}
          />
        ) : (
          // The bar draws the icon; this takes the touch so the menu can anchor to the slot.
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={filter.accessibilityLabel}
            onPress={open}
            style={{ width: ACTION_SIZE, height: ACTION_SIZE }}
          />
        )
      }
    </AndroidAnchoredMenu>
  ) : null;
  return (
    <View className="bg-header" style={{ paddingTop, paddingBottom }}>
      {searching ? (
        <View
          className="flex-row items-center gap-1"
          style={{
            height,
            paddingStart: ACTION_END_INSET,
            paddingEnd: filterMenu ? ACTION_END_INSET : 16,
          }}
        >
          <AndroidHeaderIconButton
            accessibilityLabel={gt`Close search`}
            icon="arrow.left"
            onPress={search.onClose}
          />
          {search.field}
          {filterMenu}
        </View>
      ) : (
        <View>
          <NativeAppBar
            title={
              <RNHostView matchContents={{ vertical: true }}>
                <View
                  collapsable={false}
                  className="justify-center"
                  style={{ height: ACTION_SIZE }}
                >
                  {props.titleContent ?? (
                    <AppText textRole="title" numberOfLines={1} className="text-header-foreground">
                      {props.title}
                    </AppText>
                  )}
                </View>
              </RNHostView>
            }
            // Always present, clipped to nothing when unused: a slot inserted after the bar first
            // composes never shows, and the host's first frame has no content yet.
            nativeNavigationIcon={
              <Box
                modifiers={[
                  pinnedThreads ? size(ACTION_SIZE, ACTION_SIZE) : size(0, 0),
                  clip(Shapes.Rectangle),
                ]}
              >
                <IconButton
                  enabled={pinnedThreads !== undefined}
                  onClick={pinnedThreads?.onPress}
                  modifiers={[
                    size(ACTION_SIZE, ACTION_SIZE),
                    ...(pinnedThreads
                      ? [semantics({ contentDescription: pinnedThreads.accessibilityLabel })]
                      : []),
                  ]}
                >
                  <BadgedBox>
                    <Icon source={PIN_ICON} size={24} tint={pinnedThreads ? tint : "transparent"} />
                    <BadgedBox.Badge>
                      <Badge containerColor={badge.container} contentColor={badge.content}>
                        <NativeText color={badge.content}>{badgeLabel}</NativeText>
                      </Badge>
                    </BadgedBox.Badge>
                  </BadgedBox>
                </IconButton>
              </Box>
            }
            // Both slots always exist: Expo UI applies a child insert or removal a frame before the
            // other children's new props, so changing the slot count drew the wrong glyph mid-switch.
            nativeActions={
              <>
                {/* Drawn here, touched through the menu overlay below, like the filter. */}
                <Box
                  contentAlignment="center"
                  modifiers={[
                    needsYou ? size(ACTION_SIZE, ACTION_SIZE) : size(0, 0),
                    clip(Shapes.Rectangle),
                  ]}
                >
                  <BadgedBox>
                    <Icon source={INBOX_ICON} size={24} tint={needsYou ? tint : "transparent"} />
                    <BadgedBox.Badge>
                      <Badge
                        containerColor={needsYouBadge.container}
                        contentColor={needsYouBadge.content}
                      >
                        <NativeText color={needsYouBadge.content}>
                          {needsYouCount > 99 ? "99+" : String(needsYouCount)}
                        </NativeText>
                      </Badge>
                    </BadgedBox.Badge>
                  </BadgedBox>
                </Box>
                {/* Not a Compose button: a disabled one would stay in the accessibility tree unnamed. */}
                <Box contentAlignment="center" modifiers={[size(ACTION_SIZE, ACTION_SIZE)]}>
                  <Icon source={SEARCH_ICON} size={24} tint={search ? tint : "transparent"} />
                </Box>
                <Box contentAlignment="center" modifiers={[size(ACTION_SIZE, ACTION_SIZE)]}>
                  <Icon
                    source={filter?.customized ? FILTER_FILLED_ICON : FILTER_ICON}
                    size={24}
                    tint={filter ? tint : "transparent"}
                  />
                </Box>
              </>
            }
          />
          {search ? (
            <Pressable
              accessibilityLabel={search.accessibilityLabel}
              accessibilityRole="button"
              android_ripple={{ borderless: true, radius: 20 }}
              onPress={search.onOpen}
              className="absolute"
              style={{
                right: ACTION_END_INSET + ACTION_SIZE,
                top: (height - ACTION_SIZE) / 2,
                width: ACTION_SIZE,
                height: ACTION_SIZE,
              }}
            />
          ) : null}
          {filter ? (
            <View
              className="absolute"
              style={{ right: ACTION_END_INSET, top: (height - ACTION_SIZE) / 2 }}
            >
              {filterMenu}
            </View>
          ) : null}
          {needsYou ? (
            <View
              className="absolute"
              // Search and the filter always take a slot each after it.
              style={{
                right: ACTION_END_INSET + 2 * ACTION_SIZE,
                top: (height - ACTION_SIZE) / 2,
              }}
            >
              <AndroidAnchoredMenu
                title={needsYou.title}
                actions={needsYou.actions}
                onPressAction={({ nativeEvent }) => needsYou.onSelect(nativeEvent.event)}
              >
                {(open) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={needsYou.accessibilityLabel}
                    onPress={open}
                    style={{ width: ACTION_SIZE, height: ACTION_SIZE }}
                  />
                )}
              </AndroidAnchoredMenu>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}
