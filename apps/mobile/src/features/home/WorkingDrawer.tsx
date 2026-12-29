import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { GestureDetector, useNativeGesture, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  scrollTo,
  useAnimatedRef,
  useAnimatedStyle,
  useScrollOffset,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scopedThreadKey } from "../../lib/scopedEntities";
import type { ThreadListThreadRow } from "@t3tools/client-runtime/state/thread-list";
import { clearPendingReveal, startReturnPulse, usePendingReveal } from "./return-pulse";
import { SwipeableScrollGateProvider, useSwipeableScrollGate } from "./thread-swipe-actions";

type Stop = "closed" | "peek" | "half" | "full";

function threadKey(row: ThreadListThreadRow) {
  return scopedThreadKey(row.item.thread.environmentId, row.item.thread.id);
}

export function WorkingDrawer(props: {
  readonly rows: readonly ThreadListThreadRow[];
  readonly visible: boolean;
  readonly bottom: number;
  readonly onHeightChange: (height: number) => void;
  readonly renderHeader: (expanded: boolean, toggle: () => void) => ReactNode;
  readonly renderRow: (
    item: ThreadListThreadRow,
    gesture: ReturnType<typeof useNativeGesture>,
  ) => ReactNode;
}) {
  const { rows, visible, onHeightChange } = props;
  const [stop, setStop] = useState<Stop>("closed");
  const [returned, setReturned] = useState<string | null>(null);
  const [available, setAvailable] = useState(0);
  const [handle, setHandle] = useState(48);
  const [rowHeight, setRowHeight] = useState(0);
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(scroll);
  const fromHeader = useSharedValue(false);
  const gate = useSwipeableScrollGate();
  const nativeGesture = useNativeGesture();
  const pending = usePendingReveal();
  const target = rows.find((row) => threadKey(row) === returned);
  const returningHere = pending && rows.some((row) => threadKey(row) === pending.threadKey);
  if (visible && pending && !returningHere && (stop !== "closed" || returned !== null)) {
    setStop("closed");
    setReturned(null);
  } else if (returned !== null && !target) {
    setReturned(null);
    if (stop === "peek") setStop("closed");
  }
  const expanded = stop === "half" || stop === "full";
  const peek = target ? handle + rowHeight : handle;
  const half = Math.max(handle, available / 2);
  const height =
    stop === "full" ? available : stop === "half" ? half : stop === "peek" ? peek : handle;
  const current = useSharedValue(48);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- consume the same one-shot Back request as the main list, even when blinking is off
  useEffect(() => {
    if (!visible || !pending || !returningHere || Date.now() > pending.expiresAt) return;
    const timer = setTimeout(
      () => {
        clearPendingReveal(pending);
        setReturned(pending.threadKey);
        setStop("peek");
        startReturnPulse(pending.threadKey, pending);
      },
      Math.max(0, pending.notBefore - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [pending, returningHere, visible]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reserve the settled height in the underlying list, without resizing it during a drag
  useLayoutEffect(() => {
    if (stop !== "full") scroll.current?.scrollTo({ y: 0, animated: false });
    onHeightChange(height);
    current.set(withTiming(height, { duration: 200 }));
  }, [height, current, onHeightChange, scroll, stop]);

  const pan = usePanGesture({
    simultaneousWith: nativeGesture,
    activeOffsetY: [-6, 6],
    failOffsetX: [-12, 12],
    onBegin: (event) => {
      fromHeader.set(event.y <= handle);
    },
    onUpdate: (event) => {
      // At full height native scrolling owns the list until a pull passes its first row.
      const native = !fromHeader.value && stop === "full" && current.value === available;
      if (native && (offset.value > 0 || event.changeY <= 0)) return;
      const overflow = !fromHeader.value && stop !== "full" ? offset.value : 0;
      const position = current.value + overflow - event.changeY;
      current.set(Math.max(handle, Math.min(available, position)));
      if (!fromHeader.value && (position > available || offset.value > 0)) {
        scrollTo(scroll, 0, Math.max(0, position - available), false);
      }
    },
    onDeactivate: (event) => {
      if (!fromHeader.value && current.value === available) {
        if (stop !== "full") runOnJS(setStop)("full");
        return;
      }
      const projected = current.value - event.velocityY * 0.15;
      const next =
        projected > (available + half) / 2
          ? "full"
          : projected > (handle + half) / 2
            ? "half"
            : "closed";
      current.set(
        withTiming(next === "full" ? available : next === "half" ? half : handle, {
          duration: 200,
        }),
      );
      runOnJS(setStop)(next);
    },
  });
  const style = useAnimatedStyle(() => ({ height: current.value }));
  const ordered = target ? [target, ...rows.filter((row) => row !== target)] : rows;
  return (
    <>
      <View
        className="absolute inset-x-0 bottom-0 bg-screen"
        style={{ height: props.bottom + 1 }}
      />
      <View
        pointerEvents="box-none"
        className="absolute inset-x-0 top-0 overflow-hidden"
        style={{ bottom: props.bottom }}
        onLayout={(event) => setAvailable(event.nativeEvent.layout.height)}
      >
        <GestureDetector gesture={pan}>
          <Animated.View
            className="absolute inset-x-0 bottom-0 overflow-hidden bg-screen"
            style={style}
          >
            <View
              className="border-t border-border bg-card"
              onLayout={(event) => setHandle(event.nativeEvent.layout.height)}
            >
              {props.renderHeader(expanded, () => setStop(expanded ? "closed" : "half"))}
            </View>
            <SwipeableScrollGateProvider enabled={gate.swipeEnabled}>
              <GestureDetector gesture={nativeGesture}>
                <Animated.ScrollView
                  ref={scroll}
                  {...gate.scrollGateHandlers}
                  scrollEnabled={stop === "full"}
                  scrollEventThrottle={16}
                  bounces={false}
                  overScrollMode="never"
                  importantForAccessibility={stop === "closed" ? "no-hide-descendants" : "auto"}
                  style={{ flex: 1 }}
                >
                  {ordered.map((row, index) => (
                    <View
                      key={row.key}
                      importantForAccessibility={
                        !expanded && index > 0 ? "no-hide-descendants" : "auto"
                      }
                      onLayout={
                        index === 0
                          ? (event) => setRowHeight(event.nativeEvent.layout.height)
                          : undefined
                      }
                    >
                      {props.renderRow(row, nativeGesture)}
                    </View>
                  ))}
                </Animated.ScrollView>
              </GestureDetector>
            </SwipeableScrollGateProvider>
          </Animated.View>
        </GestureDetector>
      </View>
    </>
  );
}
