import { ANDROID_PROMPT_FAN_WIDTH, walkPromptFan } from "@t3tools/shared/promptNavigation";
import { useRef, useState } from "react";
import { Platform, View, Text } from "react-native";
import { useGT } from "gt-react-native";
import * as Haptics from "expo-haptics";

type Pick = { key: string | null; text: string | undefined; commit: () => void };
type Selection = { step: number; pick: Pick | null };

export function PromptFan({
  left,
  dark,
  bottom,
  preview,
  onEnd,
}: {
  left: boolean;
  dark: boolean;
  bottom: number;
  preview: (steps: number) => Pick | null;
  onEnd: () => void;
}) {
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
      if (Platform.OS === "android")
        void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick);
      else void Haptics.selectionAsync();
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
        style={{ width: Platform.OS === "android" ? ANDROID_PROMPT_FAN_WIDTH : 12, height: 120 }}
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
