import {
  createPromptRail,
  RAIL_WIDTH,
  RAIL_PITCH,
  type RailDisplay,
  type RailPrompt,
} from "@t3tools/client-runtime/prompt-rail";
import type { LegendListRef } from "@legendapp/list/react-native";
import { walkPromptFan } from "@t3tools/shared/promptNavigation";
import { useLayoutEffect, useRef, useState } from "react";
import { Animated, Platform, View, Text } from "react-native";
import { useGT } from "gt-react-native";
import * as Haptics from "expo-haptics";

type Pick = { key: string | null; text: string | undefined; commit: () => void };
type Selection = { step: number; pick: Pick | null };

type Props = {
  listRef: { current: LegendListRef | null };
  scrollRef: { current: ((begin: boolean) => void) | null };
  left: boolean;
  dark: boolean;
  bottom: number;
  preview: (steps: number) => Pick | null;
  onEnd: () => void;
};
export function PromptFan(props: Props) {
  return Platform.OS === "android" ? <AndroidRail {...props} /> : <Fan {...props} />;
}

function Fan({ left, dark, bottom, preview, onEnd }: Props) {
  const gt = useGT();
  const start = useRef({ x: 0, y: 0, cancelled: false });
  const choices = useRef(new Map<number, Pick | null>());
  const current = useRef<Selection | null>(null);
  const [active, setActive] = useState<Selection | null>(null);
  const edge = left ? "left" : "right";
  const ink = dark ? "#eeeef1" : "#202126";
  const accent = dark ? "#a7c9ff" : "#155db7";
  const clear = () => {
    current.current = null;
    setActive(null);
  };
  const endLabel = gt`Jump to bottom`;
  const choose = (step: number) => {
    const previous = current.current;
    if (previous?.step === step) return;
    const pick =
      step === 5
        ? { key: "bottom", text: endLabel, commit: onEnd }
        : step === 0
          ? null
          : (choices.current.get(step) ?? null);
    if (step !== 0 && !pick) {
      if (previous?.step === 5) clear();
      return;
    }
    if (previous?.pick && pick && previous.pick.key === pick.key) return;
    if (previous?.pick || pick) {
      void Haptics.selectionAsync();
    }
    current.current = { step, pick };
    setActive(current.current);
  };
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: 0,
        bottom,
        left: 0,
        right: 0,
        justifyContent: "center",
        alignItems: left ? "flex-start" : "flex-end",
      }}
    >
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={gt`Prompt navigation`}
        accessibilityActions={[
          { name: "increment", label: gt`Next prompt` },
          { name: "decrement", label: gt`Previous prompt` },
          { name: "activate", label: endLabel },
        ]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName === "activate") onEnd();
          else if (actionName === "increment" || actionName === "decrement")
            preview(actionName === "increment" ? 1 : -1)?.commit();
        }}
        style={{ width: 12, height: 120 }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={({ nativeEvent: e }) => {
          clear();
          choices.current.clear();
          for (let i = -4; i <= 4; i++) {
            if (i) choices.current.set(i, preview(i));
          }
          start.current = { x: e.pageX, y: e.pageY, cancelled: false };
        }}
        onResponderMove={({ nativeEvent: e }) => {
          const origin = start.current;
          const dy = e.pageY - origin.y;
          if (!Number.isFinite(dy)) return;
          if (!current.current && Math.abs(e.pageX - origin.x) > Math.max(5, Math.abs(dy)))
            origin.cancelled = true;
          if (origin.cancelled || (!current.current && Math.abs(dy) < 5)) return;
          walkPromptFan(current.current?.step ?? 0, dy, choose);
        }}
        onResponderTerminate={clear}
        onResponderRelease={() => {
          const pick = current.current?.pick;
          clear();
          pick?.commit();
        }}
      >
        {Array.from({ length: 9 }, (_, i) => {
          const distance = Math.abs(i - 4 - Math.min(4, active?.step ?? 0));
          return (
            <View
              key={i}
              pointerEvents="none"
              style={{
                position: "absolute",
                [edge]: 0,
                top: 60 + (i - 4) * (active ? 24 : 7),
                width: active ? ([42, 28, 17, 11][distance] ?? 7) : distance === 0 ? 7 : 4,
                height: active ? (distance === 0 ? 3 : 2) : 1,
                backgroundColor: distance === 0 ? accent : dark ? "#93969b" : "#696e74",
                borderRadius: 1,
              }}
            />
          );
        })}
      </View>
      {active?.pick ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            [edge]: 50,
            top: "50%",
            transform: [{ translateY: Math.min(4, active.step) * 24 - 29 }],
            width: "68%",
            maxWidth: 260,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderRadius: 12,
            backgroundColor: dark ? "#282c33" : "#f9fafc",
            borderColor: dark ? "#515966" : "#bfc7d3",
            borderWidth: 1,
          }}
        >
          <Text style={{ color: accent, fontSize: 12, fontWeight: "600" }}>
            {active.step === 5 ? endLabel : active.step < 0 ? gt`Previous prompt` : gt`Next prompt`}{" "}
            {active.step !== 5 ? Math.abs(active.step) : null}
          </Text>
          {active.step !== 5 ? (
            <Text numberOfLines={2} style={{ color: ink, fontSize: 14 }}>
              {active.pick.key === null
                ? gt`Top of conversation`
                : active.pick.text?.trim() || gt`Attachment`}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function AndroidRail({ left, dark, bottom, listRef, scrollRef, preview, onEnd }: Props) {
  const gt = useGT();
  const [display, setDisplay] = useState<RailDisplay | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const origin = useRef({ x: 0, y: 0, local: 0, drag: false, cancel: false });
  const railRef = useRef<ReturnType<typeof createPromptRail> | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Subscribe to the native list and dispose gesture timers and animation on detach.
  useLayoutEffect(() => {
    let source: readonly unknown[] | undefined;
    let prompts: RailPrompt[] = [];
    const rail = createPromptRail({
      read() {
        const data = listRef.current?.getState().data;
        if (source !== data) {
          source = data;
          prompts = [];
          data?.forEach(
            (
              entry: { type: string; id: string; message?: { role: string; text?: string } },
              row: number,
            ) => {
              if (entry.type === "message" && entry.message?.role === "user")
                prompts.push({ row, key: entry.id, text: entry.message.text ?? "" });
            },
          );
        }
        return prompts;
      },
      jump(prompt) {
        const list = listRef.current;
        if (!list) return;
        if (!prompt) {
          void list.scrollToEnd({ animated: false });
          return;
        }
        const index = list.getState().indexByKey(prompt.key);
        if (index !== undefined)
          void list.scrollToIndex({ index, animated: false, viewOffset: 12 }).catch(() => {});
      },
      tick: () => void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick),
      render(next) {
        if (next) {
          opacity.setValue(1);
          setDisplay(next);
        } else {
          Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }).start(
            ({ finished }) => {
              if (finished) setDisplay(null);
            },
          );
        }
      },
    });
    railRef.current = rail;
    scrollRef.current = (begin) => {
      const state = listRef.current?.getState();
      if (state) rail.scroll({ first: state.start, end: state.distanceFromEnd <= 2 }, begin);
    };
    return () => {
      scrollRef.current = null;
      railRef.current = null;
      rail.dispose();
      opacity.stopAnimation();
    };
  }, [scrollRef, listRef, opacity]);
  const edge = left ? "left" : "right";
  const accent = dark ? "#adcaff" : "#235cc8";
  const endLabel = gt`Jump to bottom`;
  const count = display?.count ?? 0;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 0, right: 0, bottom: bottom + 12 }}
    >
      <Animated.View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={gt`Prompt navigation`}
        accessibilityActions={[
          { name: "increment", label: gt`Next prompt` },
          { name: "decrement", label: gt`Previous prompt` },
          { name: "activate", label: endLabel },
        ]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName === "activate") onEnd();
          else preview(actionName === "increment" ? 1 : -1)?.commit();
        }}
        pointerEvents={display ? "auto" : "none"}
        style={{
          opacity,
          width: RAIL_WIDTH,
          height: (count + 1) * RAIL_PITCH,
          alignSelf: left ? "flex-start" : "flex-end",
          alignItems: "center",
          justifyContent: "center",
        }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={({ nativeEvent: e }) => {
          railRef.current?.press(e.locationY);
          origin.current = {
            x: e.pageX,
            y: e.pageY,
            local: e.locationY,
            drag: false,
            cancel: false,
          };
        }}
        onResponderMove={({ nativeEvent: e }) => {
          const o = origin.current;
          const dy = e.pageY - o.y;
          if (!o.cancel && !o.drag && Math.abs(e.pageX - o.x) > Math.max(5, Math.abs(dy))) {
            o.cancel = true;
            railRef.current?.release();
          }
          if (o.cancel || (!o.drag && Math.abs(dy) < 5)) return;
          railRef.current?.move(o.local + dy, !o.drag);
          o.drag = true;
        }}
        onResponderRelease={() => {
          const o = origin.current;
          railRef.current?.release(!o.cancel && !o.drag ? o.local : undefined);
        }}
        onResponderTerminate={() => railRef.current?.release()}
      >
        <View
          pointerEvents="none"
          style={{ width: 16, borderRadius: 10, backgroundColor: dark ? "#302e40f5" : "#e4e8f5f5" }}
        >
          {Array.from({ length: count + 1 }, (_, i) => (
            <View
              key={i}
              style={{ height: RAIL_PITCH, alignItems: "center", justifyContent: "center" }}
            >
              <View
                style={{
                  width: i === count ? 10 : display?.slot === i ? 9 : 4,
                  height: i === count ? 4 : display?.slot === i ? 9 : 4,
                  borderRadius: 6,
                  backgroundColor: display?.slot === i ? accent : dark ? "#aaa9bb" : "#707489",
                }}
              />
            </View>
          ))}
        </View>
      </Animated.View>
      {display && display.preview !== null ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            [edge]: 42,
            bottom: (count - display.slot) * RAIL_PITCH,
            width: "68%",
            maxWidth: 260,
            padding: 10,
            borderRadius: 12,
            backgroundColor: dark ? "#2b293b" : "#e4e8f5",
          }}
        >
          <Text numberOfLines={2} style={{ color: dark ? "#fff" : "#202126" }}>
            {display.slot === count ? endLabel : display.preview || gt`Attachment`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
