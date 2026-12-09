import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

type PressHandlers = {
  readonly onPressIn?: (event: {
    readonly nativeEvent: { readonly pageX: number; readonly pageY: number };
  }) => void;
  readonly onPressOut?: () => void;
  readonly onPress?: () => void;
  readonly onAccessibilityAction?: (event: {
    readonly nativeEvent: { readonly actionName: string };
  }) => void;
};

type TouchHandlers = {
  readonly onTouchStart?: () => void;
  readonly onTouchEnd?: () => void;
};

const pressable = vi.hoisted(() => ({ current: null as PressHandlers | null }));
const touch = vi.hoisted(() => ({ current: null as TouchHandlers | null }));
const haptics = vi.hoisted(() => ({ impact: vi.fn(), notification: vi.fn() }));

vi.mock("react-native", () => ({
  View: (props: TouchHandlers & { readonly children?: ReactNode }) => {
    if (props.onTouchStart) touch.current = props;
    return <div>{props.children}</div>;
  },
  Pressable: (props: PressHandlers & { readonly children?: ReactNode }) => {
    pressable.current = props;
    return <button type="button">{props.children}</button>;
  },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: (props: { readonly children?: ReactNode }) => <div>{props.children}</div> },
  Easing: { out: () => () => 0, quad: () => 0 },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (initial: number) => {
    let value = initial;
    return { get: () => value, set: (next: number) => (value = next) };
  },
  withTiming: (value: number) => value,
}));
vi.mock("expo-haptics", () => ({
  impactAsync: haptics.impact,
  notificationAsync: haptics.notification,
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success" },
}));
vi.mock("./OverlayPortal", () => ({
  OverlayPortal: (props: { readonly children?: ReactNode }) => <>{props.children}</>,
}));
vi.mock("./useControlTheme", () => ({
  useControlTheme: () => ({ colors: { "--color-primary": "#3b82f6" } }),
}));

import {
  HOLD_TO_CLEAR_DELAY_MS,
  HOLD_TO_CLEAR_GROW_MS,
  HoldToClearPressable,
  POP_MS,
} from "./HoldToClearPressable.android";

const roots: Root[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  haptics.impact.mockClear();
  haptics.notification.mockClear();
});

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  vi.useRealTimers();
});

function renderButton(onClear?: () => void) {
  const onPress = vi.fn();
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  act(() =>
    root.render(
      <HoldToClearPressable
        accessibilityLabel="Filter threads"
        clearAccessibilityLabel="Reset filters"
        onPress={onPress}
        onClear={onClear}
      />,
    ),
  );
  const press = () => pressable.current!;
  const enter = () => act(() => press().onPressIn?.({ nativeEvent: { pageX: 10, pageY: 20 } }));
  const pressIn = () => {
    act(() => touch.current!.onTouchStart?.());
    enter();
  };
  // Pressable's order on a release: onPressOut, onPress, then the touch ends.
  const release = () => {
    act(() => press().onPressOut?.());
    act(() => press().onPress?.());
    act(() => touch.current!.onTouchEnd?.());
  };
  return { onPress, press, enter, pressIn, release };
}

it("opens the menu on a tap without clearing", () => {
  const onClear = vi.fn();
  const { onPress, press, pressIn } = renderButton(onClear);
  pressIn();
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_DELAY_MS - 50));
  act(() => press().onPressOut?.());
  act(() => press().onPress?.());
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(onClear).not.toHaveBeenCalled();
  expect(haptics.impact).not.toHaveBeenCalled();
});

it("buzzes when the bubble starts and clears when the hold pops it", () => {
  const onClear = vi.fn();
  const { onPress, press, pressIn, release } = renderButton(onClear);
  pressIn();
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_DELAY_MS));
  expect(haptics.impact).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_GROW_MS - 1));
  expect(onClear).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(haptics.notification).toHaveBeenCalledTimes(1);
  release();
  pressIn();
  release();
  expect(onClear).not.toHaveBeenCalled();
  expect(onPress).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(POP_MS));
  expect(onClear).toHaveBeenCalledTimes(1);
  expect(haptics.notification).toHaveBeenCalledTimes(1);
  expect(onPress).not.toHaveBeenCalled();
  act(() => vi.runOnlyPendingTimers());
  act(() => press().onPress?.());
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("keeps a started hold from opening the menu when the finger leaves and comes back", () => {
  const onClear = vi.fn();
  const { onPress, press, enter, pressIn, release } = renderButton(onClear);
  pressIn();
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_DELAY_MS + 100));
  act(() => press().onPressOut?.());
  enter();
  act(() => vi.advanceTimersByTime(100));
  release();
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_GROW_MS));
  expect(onPress).not.toHaveBeenCalled();
  expect(onClear).not.toHaveBeenCalled();
});

it("never clears once the button is gone", () => {
  const onClear = vi.fn();
  const { pressIn } = renderButton(onClear);
  pressIn();
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_DELAY_MS));
  act(() => roots.pop()!.unmount());
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_GROW_MS));
  expect(onClear).not.toHaveBeenCalled();
});

it("lets go of a started hold without clearing or opening the menu", () => {
  const onClear = vi.fn();
  const { onPress, pressIn, release } = renderButton(onClear);
  pressIn();
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_DELAY_MS + 100));
  release();
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_GROW_MS));
  expect(onClear).not.toHaveBeenCalled();
  expect(onPress).not.toHaveBeenCalled();
});

it("has nothing to hold when no filter is on", () => {
  const { onPress, press, pressIn } = renderButton();
  pressIn();
  act(() => vi.advanceTimersByTime(HOLD_TO_CLEAR_DELAY_MS + HOLD_TO_CLEAR_GROW_MS));
  expect(haptics.impact).not.toHaveBeenCalled();
  act(() => press().onPress?.());
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("offers the clear to screen readers", () => {
  const onClear = vi.fn();
  const { press } = renderButton(onClear);
  act(() => press().onAccessibilityAction?.({ nativeEvent: { actionName: "longpress" } }));
  expect(onClear).toHaveBeenCalledTimes(1);
});
