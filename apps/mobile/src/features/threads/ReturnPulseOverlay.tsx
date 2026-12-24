import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const PEAK = 0.36;

export function ReturnPulseOverlay({
  count,
  cycleMs,
  fullWidth,
  color,
}: {
  readonly count: number;
  readonly cycleMs: number;
  readonly fullWidth: boolean;
  readonly color: string;
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- each reveal drives a one-shot native animation
  useEffect(() => {
    const never = ReduceMotion.Never;
    const fade = (to: number, fraction: number) =>
      withTiming(to, {
        duration: cycleMs * fraction,
        easing: Easing.inOut(Easing.sin),
        reduceMotion: never,
      });
    if (reducedMotion) {
      opacity.set(
        withSequence(
          withTiming(PEAK, { duration: 0, reduceMotion: never }),
          withDelay(count * cycleMs, withTiming(0, { duration: 150, reduceMotion: never }), never),
        ),
      );
      return;
    }
    // Keep a faint tint between peaks. Only the final pulse clears the row.
    const steps = [fade(PEAK, 2 / 15)];
    for (let i = 1; i < count; i++) {
      steps.push(
        withDelay((cycleMs * 7) / 30, fade(PEAK * 0.32, 1 / 2), never),
        fade(PEAK, 4 / 15),
      );
    }
    steps.push(withDelay((cycleMs * 7) / 30, fade(0, 19 / 30), never));
    opacity.set(withSequence(...steps));
  }, [count, cycleMs, opacity, reducedMotion]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: color, borderRadius: fullWidth ? 0 : 11 },
        style,
      ]}
    />
  );
}
