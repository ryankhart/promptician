import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { OverlayPortal } from "./OverlayPortal";
import { useControlTheme } from "./useControlTheme";

// A tap must not start the bubble, so it waits a beat before growing.
export const HOLD_TO_CLEAR_DELAY_MS = 300;
export const HOLD_TO_CLEAR_GROW_MS = 600;
// Wide enough to show around a thumb and across the button beside it.
const BUBBLE_SIZE = 240;
export const POP_MS = 200;
const SHRINK_MS = 120;

/**
 * A button whose press runs `onPress`, and, when `onClear` is set, whose hold grows a bubble from
 * the finger that pops and runs `onClear`. Letting go before the pop cancels both.
 */
export function HoldToClearPressable(props: {
  readonly accessibilityLabel: string;
  readonly clearAccessibilityLabel: string;
  readonly onPress: () => void;
  readonly onClear?: () => void;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useControlTheme();
  const reducedMotion = useReducedMotion();
  // Where the finger is, in window coordinates; set while the bubble may show.
  const [bubble, setBubble] = useState<{ readonly x: number; readonly y: number } | null>(null);
  const grow = useSharedValue(0);
  const pop = useSharedValue(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set once the bubble starts, so letting go then cancels instead of opening the menu.
  const holding = useRef(false);
  const popped = useRef(false);
  // From the pop until the clear lands, so a quick tap can't open a menu with the old filters.
  const clearing = useRef(false);
  const { onClear } = props;

  const stopTimer = () => {
    if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a hold still pending when the button goes away must not clear
  useEffect(
    () => () => {
      if (holdTimer.current !== null) clearTimeout(holdTimer.current);
      if (hideTimer.current !== null) clearTimeout(hideTimer.current);
    },
    [],
  );

  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: pop.get() > 0 ? 1 - pop.get() : grow.get() === 0 ? 0 : 0.45 + grow.get() * 0.45,
    transform: [{ scale: pop.get() > 0 ? 1 + pop.get() * 0.3 : grow.get() }],
  }));

  return (
    <View
      style={props.style}
      // The physical touch, which a press can leave and re-enter: a started hold blocks its release.
      onTouchStart={() => {
        holding.current = false;
      }}
      onTouchEnd={() => {
        // After the release's onPress, which a finger lifted outside the button never gets.
        setTimeout(() => {
          holding.current = false;
        });
      }}
      onTouchCancel={() => {
        holding.current = false;
      }}
    >
      {/* In the window overlay so it spreads over the bar and the list below it. */}
      {bubble && !reducedMotion ? (
        <OverlayPortal>
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                left: bubble.x - BUBBLE_SIZE / 2,
                top: bubble.y - BUBBLE_SIZE / 2,
                width: BUBBLE_SIZE,
                height: BUBBLE_SIZE,
                borderRadius: BUBBLE_SIZE / 2,
                borderWidth: 3,
                borderColor: colors["--color-primary"],
                overflow: "hidden",
              },
              bubbleStyle,
            ]}
          >
            <View
              style={{
                flex: 1,
                backgroundColor: colors["--color-primary"],
                opacity: 0.3,
              }}
            />
          </Animated.View>
        </OverlayPortal>
      ) : null}
      <Pressable
        accessibilityLabel={props.accessibilityLabel}
        accessibilityRole="button"
        accessibilityActions={
          onClear ? [{ name: "longpress", label: props.clearAccessibilityLabel }] : undefined
        }
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "longpress") onClear?.();
        }}
        android_ripple={{ borderless: true, radius: 20 }}
        onPressIn={(event) => {
          if (holding.current || clearing.current || !onClear) return;
          popped.current = false;
          if (hideTimer.current !== null) clearTimeout(hideTimer.current);
          const { pageX, pageY } = event.nativeEvent;
          setBubble({ x: pageX, y: pageY });
          grow.set(0);
          pop.set(0);
          stopTimer();
          // Own timers, not onLongPress: Pressable drops a long press after 10dp of finger drift
          // while the press itself, and so the growing bubble, carries on.
          holdTimer.current = setTimeout(() => {
            holding.current = true;
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            grow.set(
              withTiming(1, { duration: HOLD_TO_CLEAR_GROW_MS, easing: Easing.out(Easing.quad) }),
            );
            holdTimer.current = setTimeout(() => {
              holdTimer.current = null;
              popped.current = true;
              clearing.current = true;
              pop.set(withTiming(1, { duration: POP_MS, easing: Easing.out(Easing.quad) }));
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              // After the pop: the list redrawing for the clear would otherwise swallow it.
              setTimeout(() => {
                clearing.current = false;
                setBubble(null);
                onClear();
              }, POP_MS);
            }, HOLD_TO_CLEAR_GROW_MS);
          }, HOLD_TO_CLEAR_DELAY_MS);
        }}
        onPressOut={() => {
          stopTimer();
          if (popped.current) return;
          grow.set(withTiming(0, { duration: SHRINK_MS }));
          if (hideTimer.current !== null) clearTimeout(hideTimer.current);
          hideTimer.current = setTimeout(() => setBubble(null), SHRINK_MS);
        }}
        onPress={() => {
          if (holding.current || clearing.current) return;
          props.onPress();
        }}
        style={{ width: "100%", height: "100%" }}
      />
    </View>
  );
}
