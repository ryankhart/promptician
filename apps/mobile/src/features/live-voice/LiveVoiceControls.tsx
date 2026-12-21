import * as Haptics from "expo-haptics";
import { useGT } from "gt-react-native";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { EndCallIcon, InterruptIcon, MicIcon, MicOffIcon, RetryIcon } from "./LiveVoiceIcons";
import type { LiveVoicePhase } from "./liveVoicePresentation";

interface LiveVoiceControlProps {
  readonly phase: LiveVoicePhase;
  readonly muted: boolean;
  readonly onToggleMute: () => void;
  readonly onInterrupt: () => void;
  readonly onEnd: () => void;
  readonly onRetry: () => void;
}

/** Round Mute, Interrupt, and red End controls shared by Focus and Transcript. */
export function LiveVoiceRoundControls(props: LiveVoiceControlProps) {
  const gt = useGT();
  const isError = props.phase === "error";
  const canInterrupt = props.phase === "speaking";
  const canMute =
    props.phase === "connecting" || props.phase === "listening" || props.phase === "speaking";

  if (isError) {
    return (
      <View className="flex-row items-center justify-center gap-6">
        <View className="items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Retry live voice`}
            onPress={() => {
              void Haptics.selectionAsync();
              props.onRetry();
            }}
            className="h-[58px] w-[58px] items-center justify-center rounded-full active:opacity-80"
            style={{
              backgroundColor: "#22D3EE",
            }}
          >
            <RetryIcon color="#04121E" size={22} />
          </Pressable>
          <Text className="text-xs font-t3-medium" style={{ color: "#CBD5E1" }}>
            {gt`Retry`}
          </Text>
        </View>
        <View className="items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Close live voice`}
            onPress={() => {
              void Haptics.selectionAsync();
              props.onEnd();
            }}
            className="h-[58px] w-[58px] items-center justify-center rounded-full active:opacity-80"
            style={{
              backgroundColor: "#EF4444",
            }}
          >
            <EndCallIcon color="#FFFFFF" size={24} />
          </Pressable>
          <Text className="text-xs font-t3-medium" style={{ color: "#CBD5E1" }}>
            {gt`Close`}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View className="flex-row items-center justify-center gap-7">
      <View className="items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.muted ? gt`Unmute microphone` : gt`Mute microphone`}
          accessibilityState={{ selected: props.muted, disabled: !canMute }}
          disabled={!canMute}
          onPress={() => {
            void Haptics.selectionAsync();
            props.onToggleMute();
          }}
          className="h-[58px] w-[58px] items-center justify-center rounded-full active:opacity-80"
          style={{
            backgroundColor: props.muted ? "#F8FAFC" : "rgba(255, 255, 255, 0.11)",
            borderWidth: 1,
            borderColor: props.muted ? "#F8FAFC" : "rgba(255, 255, 255, 0.16)",
            opacity: canMute ? 1 : 0.45,
          }}
        >
          {props.muted ? (
            <MicOffIcon color="#060D1A" size={23} />
          ) : (
            <MicIcon color="#F8FAFC" size={23} />
          )}
        </Pressable>
        <Text className="text-xs font-t3-medium" style={{ color: "#CBD5E1" }}>
          {props.muted ? gt`Unmute` : gt`Mute`}
        </Text>
      </View>

      <View className="items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Interrupt reply`}
          accessibilityState={{ disabled: !canInterrupt }}
          disabled={!canInterrupt}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            props.onInterrupt();
          }}
          className="h-[58px] w-[58px] items-center justify-center rounded-full active:opacity-80"
          style={{
            backgroundColor: canInterrupt ? "rgba(34, 211, 238, 0.2)" : "rgba(255, 255, 255, 0.08)",
            borderWidth: 1,
            borderColor: canInterrupt ? "rgba(34, 211, 238, 0.55)" : "rgba(255, 255, 255, 0.12)",
            opacity: canInterrupt ? 1 : 0.42,
          }}
        >
          <InterruptIcon color={canInterrupt ? "#67E8F9" : "#94A3B8"} size={23} />
        </Pressable>
        <Text
          className="text-xs font-t3-medium"
          style={{ color: canInterrupt ? "#E0F2FE" : "#94A3B8" }}
        >
          {gt`Interrupt`}
        </Text>
      </View>

      <View className="items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`End live voice call`}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            props.onEnd();
          }}
          className="h-[62px] w-[62px] items-center justify-center rounded-full active:opacity-80"
          style={{
            backgroundColor: "#EF4444",
          }}
        >
          <EndCallIcon color="#FFFFFF" size={25} />
        </Pressable>
        <Text className="text-xs font-t3-medium" style={{ color: "#FCA5A5" }}>
          {gt({ context: "verb, end a live voice call" })`End`}
        </Text>
      </View>
    </View>
  );
}

/** Compact controls row rendered inside the mint-ink Dock above the composer. */
export function LiveVoiceDockControls(props: LiveVoiceControlProps) {
  const gt = useGT();
  const isError = props.phase === "error";
  const canInterrupt = props.phase === "speaking";
  const canMute =
    props.phase === "connecting" || props.phase === "listening" || props.phase === "speaking";

  if (isError) {
    return (
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Retry live voice`}
          onPress={() => {
            void Haptics.selectionAsync();
            props.onRetry();
          }}
          className="h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-full px-3 active:opacity-80"
          style={{ backgroundColor: "#34D399" }}
        >
          <RetryIcon color="#06211B" size={15} />
          <Text className="text-xs font-t3-bold" style={{ color: "#06211B" }}>
            {gt`Retry`}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Dismiss live voice error`}
          onPress={() => {
            void Haptics.selectionAsync();
            props.onEnd();
          }}
          className="h-9 flex-row items-center justify-center rounded-full px-4 active:opacity-80"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.1)",
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.14)",
          }}
        >
          <Text className="text-xs font-t3-semibold" style={{ color: "#ECFEF7" }}>
            {gt`Dismiss`}
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="flex-row items-center gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.muted ? gt`Unmute microphone` : gt`Mute microphone`}
        accessibilityState={{ selected: props.muted, disabled: !canMute }}
        disabled={!canMute}
        onPress={() => {
          void Haptics.selectionAsync();
          props.onToggleMute();
        }}
        className="h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-full px-3 active:opacity-80"
        style={{
          backgroundColor: props.muted ? "#ECFEF7" : "rgba(94, 234, 212, 0.12)",
          borderWidth: 1,
          borderColor: props.muted ? "#ECFEF7" : "rgba(94, 234, 212, 0.24)",
          opacity: canMute ? 1 : 0.45,
        }}
      >
        {props.muted ? (
          <MicOffIcon color="#071A17" size={15} />
        ) : (
          <MicIcon color="#A7F3D0" size={15} />
        )}
        <Text
          className="text-xs font-t3-semibold"
          numberOfLines={1}
          style={{ color: props.muted ? "#071A17" : "#D1FAE5" }}
        >
          {props.muted ? gt`Unmute` : gt`Mute`}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`Interrupt reply`}
        accessibilityState={{ disabled: !canInterrupt }}
        disabled={!canInterrupt}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          props.onInterrupt();
        }}
        className="h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-full px-3 active:opacity-80"
        style={{
          backgroundColor: canInterrupt ? "rgba(34, 211, 238, 0.22)" : "rgba(255, 255, 255, 0.06)",
          borderWidth: 1,
          borderColor: canInterrupt ? "rgba(34, 211, 238, 0.45)" : "rgba(255, 255, 255, 0.1)",
          opacity: canInterrupt ? 1 : 0.45,
        }}
      >
        <InterruptIcon color={canInterrupt ? "#67E8F9" : "#94C7B8"} size={15} />
        <Text
          className="text-xs font-t3-semibold"
          numberOfLines={1}
          style={{ color: canInterrupt ? "#E0F2FE" : "#94C7B8" }}
        >
          {gt`Interrupt`}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`End live voice call`}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          props.onEnd();
        }}
        className="h-9 flex-row items-center justify-center gap-1.5 rounded-full px-4 active:opacity-80"
        style={{ backgroundColor: "#EF4444" }}
      >
        <EndCallIcon color="#FFFFFF" size={16} />
        <Text className="text-xs font-t3-bold" numberOfLines={1} style={{ color: "#FFFFFF" }}>
          {gt({ context: "verb, end a live voice call" })`End`}
        </Text>
      </Pressable>
    </View>
  );
}
