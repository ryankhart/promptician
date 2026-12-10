import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { DEFAULT_SIDEBAR_CHIP_LINES, DEFAULT_SIDEBAR_CLEAR_PINNED_LIMIT } from "@t3tools/contracts";
import type { SidebarThreadListLayout } from "@t3tools/contracts/settings";
import { AsyncResult } from "effect/reactivity";
import { useGT } from "gt-react-native";
import { useEffectEvent, useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import type {
  ThreadListBoxSizes,
  ThreadListClearPinnedState,
  ThreadListTab,
} from "../../persistence/mobile-preferences";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import { threadListV2NeedsAttention } from "../threads/threadListV2";

export const DEFAULT_PHONE_THREAD_LIST_LAYOUT: SidebarThreadListLayout = "drawer";
const DEFAULT_BOX_SIZES: ThreadListBoxSizes = { pinned: 0.3, tray: 0.22 };
const MIN_BOX_HEIGHT = 72;

/** The phone's thread list layout and its options, saved on this device. */
export function useThreadListLayoutPreferences() {
  const preferences = useAtomValue(mobilePreferencesAtom);
  const save = useAtomCommand(saveMobilePreferences);
  const value = AsyncResult.isSuccess(preferences) ? preferences.value : null;
  return {
    ready: value !== null,
    layout: value?.threadListLayout ?? DEFAULT_PHONE_THREAD_LIST_LAYOUT,
    clearPinnedLimit: value?.threadListClearPinnedLimit ?? DEFAULT_SIDEBAR_CLEAR_PINNED_LIMIT,
    clearPinned: value?.threadListClearPinned ?? ("limited" as ThreadListClearPinnedState),
    chipLines: value?.threadListChipLines ?? DEFAULT_SIDEBAR_CHIP_LINES,
    boxesShowPinned: value?.threadListBoxesShowPinned ?? true,
    boxesShowTray: value?.threadListBoxesShowTray ?? true,
    boxSizes: value?.threadListBoxSizes ?? DEFAULT_BOX_SIZES,
    tab: value?.threadListTab ?? ("threads" as ThreadListTab),
    save,
  };
}

const CHIP_HEIGHT = 30;
const CHIP_GAP = 6;

export function PinnedChipStrip(props: {
  readonly threads: readonly EnvironmentThreadShell[];
  readonly lines: number;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
}) {
  const gt = useGT();
  if (props.threads.length === 0) return null;
  return (
    <ScrollView
      accessibilityLabel={gt`Pinned threads`}
      className="mx-4 mb-1 mt-3 grow-0"
      style={{ maxHeight: props.lines * CHIP_HEIGHT + (props.lines - 1) * CHIP_GAP }}
      contentContainerClassName="flex-row flex-wrap"
      contentContainerStyle={{ gap: CHIP_GAP }}
      nestedScrollEnabled
      showsVerticalScrollIndicator
    >
      {props.threads.map((thread) => {
        const attention = threadListV2NeedsAttention(thread);
        return (
          <Pressable
            key={`${thread.environmentId}:${thread.id}`}
            accessibilityRole="button"
            accessibilityLabel={thread.title}
            onPress={() => props.onOpen(thread)}
            className="max-w-[48%] flex-row items-center gap-1.5 rounded-full border border-border bg-card px-3"
            style={({ pressed }) => ({ height: CHIP_HEIGHT, opacity: pressed ? 0.6 : 1 })}
          >
            {attention ? <View className="size-1.5 rounded-full bg-primary" /> : null}
            <Text
              numberOfLines={1}
              className={cn("shrink text-sm text-foreground", attention && "font-t3-bold")}
            >
              {thread.title || gt`Thread`}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function ThreadListTabs(props: {
  readonly tab: ThreadListTab;
  readonly onTabChange: (tab: ThreadListTab) => void;
  readonly pinnedCount: number;
  readonly pinnedAttention: number;
  readonly threadCount: number;
}) {
  const gt = useGT();
  const tabs: ReadonlyArray<{ id: ThreadListTab; label: string; count: number | null }> = [
    { id: "pinned", label: gt`Pinned`, count: props.pinnedCount },
    { id: "threads", label: gt`Threads`, count: props.threadCount },
    { id: "shelves", label: gt`Shelves`, count: null },
  ];
  return (
    <View
      accessibilityRole="tablist"
      className="mx-4 mb-1 mt-3 flex-row gap-1 rounded-xl bg-card p-1"
    >
      {tabs.map((tab) => {
        const selected = props.tab === tab.id;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => props.onTabChange(tab.id)}
            className={cn(
              "min-h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg px-2",
              selected && "bg-primary/15",
            )}
          >
            <Text
              numberOfLines={1}
              className={cn(
                "text-sm",
                selected ? "font-t3-bold text-foreground" : "text-foreground-muted",
              )}
            >
              {tab.label}
            </Text>
            {tab.count === null ? null : (
              <Text className="text-sm tabular-nums text-foreground-muted">{tab.count}</Text>
            )}
            {tab.id === "pinned" && props.pinnedAttention > 0 ? (
              <View className="min-w-5 items-center rounded-full bg-primary px-1.5">
                <Text className="text-xs font-t3-bold tabular-nums text-primary-foreground">
                  {props.pinnedAttention}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Pinned, the rest, and the shelves in their own scrolling boxes, split by draggable borders. */
export function ThreadListBoxes(props: {
  readonly pinned: ReactNode | null;
  readonly main: ReactNode;
  readonly tray: ReactNode | null;
  readonly sizes: ThreadListBoxSizes;
  readonly onSizesChange: (sizes: ThreadListBoxSizes) => void;
}) {
  const [height, setHeight] = useState(0);
  const [drag, setDrag] = useState<{
    readonly start: ThreadListBoxSizes;
    readonly sizes: ThreadListBoxSizes;
  } | null>(null);
  const sizes = drag?.sizes ?? props.sizes;
  const resize = (edge: "pinned" | "tray", start: ThreadListBoxSizes, dy: number) => {
    if (height <= 0) return start;
    const minShare = MIN_BOX_HEIGHT / height;
    const other =
      edge === "pinned" ? (props.tray ? start.tray : 0) : props.pinned ? start.pinned : 0;
    const max = Math.max(minShare, 1 - other - minShare);
    const raw = edge === "pinned" ? start.pinned + dy / height : start.tray - dy / height;
    return { ...start, [edge]: Math.min(Math.max(raw, minShare), max) };
  };
  const handle = (edge: "pinned" | "tray") => (
    <BoxResizeHandle
      edge={edge}
      onStart={() => setDrag({ start: props.sizes, sizes: props.sizes })}
      onMove={(dy) =>
        setDrag((current) =>
          current ? { ...current, sizes: resize(edge, current.start, dy) } : current,
        )
      }
      onEnd={(dy, cancelled) => {
        const start = drag?.start ?? props.sizes;
        setDrag(null);
        if (!cancelled) props.onSizesChange(resize(edge, start, dy));
      }}
      onReset={() => props.onSizesChange({ ...props.sizes, [edge]: DEFAULT_BOX_SIZES[edge] })}
    />
  );
  return (
    <View className="flex-1" onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      {props.pinned ? (
        <>
          <View
            testID="thread-list-box-pinned"
            style={{ height: Math.max(MIN_BOX_HEIGHT, sizes.pinned * height) }}
          >
            {props.pinned}
          </View>
          {handle("pinned")}
        </>
      ) : null}
      <View testID="thread-list-box-main" className="flex-1" style={{ minHeight: MIN_BOX_HEIGHT }}>
        {props.main}
      </View>
      {props.tray ? (
        <>
          {handle("tray")}
          <View
            testID="thread-list-box-tray"
            style={{ height: Math.max(MIN_BOX_HEIGHT, sizes.tray * height) }}
          >
            {props.tray}
          </View>
        </>
      ) : null}
    </View>
  );
}

function BoxResizeHandle(props: {
  readonly edge: "pinned" | "tray";
  readonly onStart: () => void;
  readonly onMove: (dy: number) => void;
  readonly onEnd: (dy: number, cancelled: boolean) => void;
  readonly onReset: () => void;
}) {
  const gt = useGT();
  const onStart = useEffectEvent(() => props.onStart());
  const onMove = useEffectEvent((dy: number) => props.onMove(dy));
  const onEnd = useEffectEvent((dy: number, cancelled: boolean) => props.onEnd(dy, cancelled));
  const onReset = useEffectEvent(() => props.onReset());
  // The worklets plugin copies what these callbacks close over when the gesture is built,
  // so the drop reads its translation from the final event.
  const [gesture] = useState(() =>
    Gesture.Exclusive(
      Gesture.Tap()
        .numberOfTaps(2)
        .runOnJS(true)
        .onEnd(() => onReset()),
      Gesture.Pan()
        .shouldCancelWhenOutside(false)
        .runOnJS(true)
        .onStart(() => onStart())
        .onUpdate((event) => onMove(event.translationY))
        .onFinalize((event, success) => onEnd(event.translationY, !success)),
    ),
  );
  return (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        accessibilityRole="adjustable"
        accessibilityLabel={
          props.edge === "pinned" ? gt`Resize pinned box` : gt`Resize shelves box`
        }
        className="h-5 items-center justify-center"
      >
        <View className="h-1 w-10 rounded-full bg-border" />
      </View>
    </GestureDetector>
  );
}
