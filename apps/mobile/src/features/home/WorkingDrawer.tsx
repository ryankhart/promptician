import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { GestureDetector, useNativeGesture, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scopedThreadKey } from "../../lib/scopedEntities";
import type { ThreadListV2ThreadListItem } from "../threads/threadListV2";
import { clearPendingReveal, startReturnPulse, usePendingReveal } from "./return-pulse";
import { SwipeableScrollGateProvider, useSwipeableScrollGate } from "./thread-swipe-actions";

type Stop = "closed" | "peek" | "half" | "full";

function threadKey(row: ThreadListV2ThreadListItem) {
  return scopedThreadKey(row.item.thread.environmentId, row.item.thread.id);
}

export function WorkingDrawer(props: {
  readonly rows: readonly ThreadListV2ThreadListItem[];
  readonly visible: boolean;
  readonly bottom: number;
  readonly onHeightChange: (height: number) => void;
  readonly renderHeader: (expanded: boolean, toggle: () => void) => ReactNode;
  readonly renderRow: (
    item: ThreadListV2ThreadListItem,
    gesture: ReturnType<typeof useNativeGesture>,
  ) => ReactNode;
}) {
  const { rows, visible, onHeightChange } = props;
  const [stop, setStop] = useState<Stop>("closed");
  const [returned, setReturned] = useState<string | null>(null);
  const [available, setAvailable] = useState(0);
  const [handle, setHandle] = useState(48);
  const [rowHeight, setRowHeight] = useState(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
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
  const origin = useSharedValue(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- consume the same one-shot Back request as the main list, even when blinking is off
  useEffect(() => {
    if (!visible || !pending || !returningHere || Date.now() > pending.expiresAt) return;
    const timer = setTimeout(
      () => {
        clearPendingReveal(pending);
        setReturned(pending.threadKey);
        scroll.current?.scrollTo({ y: 0, animated: false });
        setStop("peek");
        startReturnPulse(pending.threadKey, pending);
      },
      Math.max(0, pending.notBefore - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [pending, returningHere, visible]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reserve the settled height in the underlying list, without resizing it during a drag
  useLayoutEffect(() => {
    onHeightChange(height);
    current.set(withTiming(height, { duration: 200 }));
  }, [height, current, onHeightChange]);

  const pan = usePanGesture({
    activeOffsetY: [-6, 6],
    onActivate: () => {
      origin.set(current.value);
    },
    onUpdate: (event) => {
      current.set(Math.max(handle, Math.min(available, origin.value - event.translationY)));
    },
    onDeactivate: (event) => {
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
        <Animated.View
          className="absolute inset-x-0 bottom-0 overflow-hidden bg-screen"
          style={style}
        >
          <GestureDetector gesture={pan}>
            <View
              className="border-t border-border bg-card"
              onLayout={(event) => setHandle(event.nativeEvent.layout.height)}
            >
              {props.renderHeader(expanded, () => setStop(expanded ? "closed" : "half"))}
            </View>
          </GestureDetector>
          <SwipeableScrollGateProvider enabled={gate.swipeEnabled}>
            <GestureDetector gesture={nativeGesture}>
              <ScrollView
                ref={scroll}
                {...gate.scrollGateHandlers}
                scrollEnabled={expanded}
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
              </ScrollView>
            </GestureDetector>
          </SwipeableScrollGateProvider>
        </Animated.View>
      </View>
    </>
  );
}
