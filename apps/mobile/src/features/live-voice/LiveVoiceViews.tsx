import type { LiveVoiceCall } from "@t3tools/client-runtime/live-voice";
import * as Haptics from "expo-haptics";
import { T, useGT, useMessages } from "gt-react-native";
import { useRef } from "react";
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StatusBar,
  Text as SystemText,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { LiveVoiceDockControls, LiveVoiceRoundControls } from "./LiveVoiceControls";
import { ExpandIcon, MinimizeIcon, TranscriptIcon } from "./LiveVoiceIcons";
import {
  formatLiveVoiceDuration,
  liveVoiceLatestCaption,
  liveVoiceSpeakerLabel,
  liveVoiceStatusLabel,
  type LiveVoicePhase,
  type LiveVoiceTaskStatus,
} from "./liveVoicePresentation";
import { FocusWaveVisualizer, LiveVoiceAudioBars } from "./LiveVoiceVisuals";

const GPT_LIVE_ACCOUNT_LABEL = "GPT-Live · ChatGPT Pro";

function statusDotColor(phase: LiveVoicePhase, muted: boolean): string {
  if (phase === "error") return "#F87171";
  if (phase === "connecting") return "#A78BFA";
  if (muted) return "#FBBF24";
  if (phase === "speaking") return "#22D3EE";
  return "#34D399";
}

function taskToneColor(tone: LiveVoiceTaskStatus["tone"]): string {
  if (tone === "attention") return "#FBBF24";
  if (tone === "working") return "#34D399";
  return "#64748B";
}

/** Tabular system figures match DictationElapsedTime so the timer never jitters. */
function TabularTimer(props: { readonly seconds: number; readonly color: string }) {
  return (
    <SystemText
      numberOfLines={1}
      style={{
        fontSize: 12,
        fontWeight: "600",
        color: props.color,
        fontVariant: ["tabular-nums"],
      }}
    >
      {formatLiveVoiceDuration(props.seconds)}
    </SystemText>
  );
}

/** Tappable thread work status pill shown above Focus controls and inside Transcript. */
function TaskStatusPill(props: {
  readonly taskStatus: LiveVoiceTaskStatus;
  readonly onPress: () => void;
  readonly surface: "focus" | "sheet";
}) {
  const gt = useGT();
  const dotColor = taskToneColor(props.taskStatus.tone);
  const bg = props.surface === "focus" ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.06)";
  const border =
    props.taskStatus.tone === "attention"
      ? "rgba(251, 191, 36, 0.42)"
      : props.taskStatus.tone === "working"
        ? "rgba(52, 211, 153, 0.34)"
        : "rgba(148, 163, 184, 0.2)";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        props.taskStatus.detail
          ? `${props.taskStatus.label}, ${props.taskStatus.detail}`
          : props.taskStatus.label
      }
      accessibilityHint={gt`Switches to dock view to inspect the thread`}
      onPress={() => {
        void Haptics.selectionAsync();
        props.onPress();
      }}
      className="flex-row items-center gap-2.5 rounded-2xl px-3.5 py-2.5 active:opacity-80"
      style={{
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: border,
      }}
    >
      <View className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor }} />
      <View className="min-w-0 flex-1">
        <Text className="text-xs font-t3-semibold" numberOfLines={1} style={{ color: "#F1F5F9" }}>
          {props.taskStatus.label}
        </Text>
        {props.taskStatus.detail ? (
          <Text className="text-[11px]" numberOfLines={1} style={{ color: "#94A3B8" }}>
            {props.taskStatus.detail}
          </Text>
        ) : null}
      </View>
      <View className="shrink-0 flex-row items-center gap-1">
        <Text className="text-[11px] font-t3-medium" style={{ color: "#94A3B8" }}>
          {gt`View thread`}
        </Text>
        <SymbolView name="chevron.right" size={11} tintColor="#94A3B8" type="monochrome" />
      </View>
    </Pressable>
  );
}

/**
 * Full-screen dark navy immersive Focus view.
 * Luminous multiline cyan/mint/violet flowing wave SVG, status, big centered live caption,
 * GPT-Live · ChatGPT Pro, tappable task status above round Mute / Interrupt / End controls.
 */
export function LiveVoiceFocusView(props: {
  readonly call: LiveVoiceCall;
  readonly taskStatus: LiveVoiceTaskStatus;
  readonly captionPulse: number;
  readonly onMinimize: () => void;
  readonly onOpenTranscript: () => void;
  readonly onRetry: () => void;
}) {
  const gt = useGT();
  const resolveMessage = useMessages();
  const insets = useSafeAreaInsets();
  const { call } = props;
  const latest = liveVoiceLatestCaption(call.entries);
  const statusLabel = liveVoiceStatusLabel(call.phase, call.muted, resolveMessage);
  const dotColor = statusDotColor(call.phase, call.muted);

  const captionText =
    call.phase === "error"
      ? (call.error ?? gt`Live voice disconnected.`)
      : latest
        ? latest.text
        : call.phase === "connecting"
          ? gt`Connecting live voice…`
          : call.muted
            ? gt`Microphone muted`
            : gt`Listening…`;

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(140)}
      className="flex-1"
      style={{
        backgroundColor: "#060D1A",
        paddingTop: Math.max(insets.top, 14),
        paddingBottom: Math.max(insets.bottom, 18),
      }}
    >
      <StatusBar barStyle="light-content" />

      {/* Top chrome: minimize to dock, live status + timer, transcript button */}
      <View className="flex-row items-center justify-between px-4 pb-2 pt-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Minimize to dock`}
          onPress={() => {
            void Haptics.selectionAsync();
            props.onMinimize();
          }}
          className="h-11 w-11 items-center justify-center rounded-full active:opacity-75"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.08)",
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.12)",
          }}
        >
          <MinimizeIcon color="#E2E8F0" size={20} />
        </Pressable>

        <View
          accessible
          accessibilityLiveRegion="polite"
          className="flex-row items-center gap-2 rounded-full px-3.5 py-1.5"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.07)",
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.12)",
          }}
        >
          <View className="h-2 w-2 rounded-full" style={{ backgroundColor: dotColor }} />
          <Text className="text-xs font-t3-semibold" style={{ color: "#F1F5F9" }}>
            {statusLabel}
          </Text>
          {call.elapsed > 0 || call.phase === "listening" || call.phase === "speaking" ? (
            <>
              <View
                className="h-3 w-[1px]"
                style={{ backgroundColor: "rgba(255, 255, 255, 0.18)" }}
              />
              <TabularTimer seconds={call.elapsed} color="#CBD5E1" />
            </>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Open live transcript`}
          onPress={() => {
            void Haptics.selectionAsync();
            props.onOpenTranscript();
          }}
          className="h-11 flex-row items-center justify-center gap-1.5 rounded-full px-3 active:opacity-75"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.08)",
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.12)",
          }}
        >
          <TranscriptIcon color="#E2E8F0" size={17} />
          {call.entries.length > 0 ? (
            <SystemText
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: "#CBD5E1",
                fontVariant: ["tabular-nums"],
              }}
            >
              {call.entries.length}
            </SystemText>
          ) : null}
        </Pressable>
      </View>

      {/* Center immersive stage: luminous flowing wave + big centered caption + account badge */}
      <View className="min-h-0 flex-1 items-center justify-center px-6">
        <View className="w-full max-w-[440px] items-center">
          <FocusWaveVisualizer
            phase={call.phase}
            muted={call.muted}
            captionPulse={props.captionPulse}
          />

          <View className="mt-5 min-h-[120px] w-full items-center justify-center px-2">
            {latest && call.phase !== "error" ? (
              <Text
                className="mb-2 text-xs font-t3-semibold uppercase tracking-wider"
                style={{ color: latest.role === "user" ? "#5EEAD4" : "#A78BFA" }}
              >
                {liveVoiceSpeakerLabel(latest.role, resolveMessage)}
              </Text>
            ) : null}
            <Text
              accessibilityRole={call.phase === "error" ? "alert" : undefined}
              accessibilityLiveRegion={call.phase === "error" ? "assertive" : "polite"}
              className="text-center font-t3-medium"
              numberOfLines={5}
              ellipsizeMode="head"
              style={{
                fontSize: 22,
                lineHeight: 31,
                color: call.phase === "error" ? "#FCA5A5" : "#F8FAFC",
              }}
            >
              {captionText}
            </Text>
          </View>

          <View
            className="mt-4 rounded-full px-3.5 py-1"
            style={{
              backgroundColor: "rgba(15, 23, 42, 0.85)",
              borderWidth: 1,
              borderColor: "rgba(148, 163, 184, 0.18)",
            }}
          >
            <Text className="text-xs font-t3-medium" style={{ color: "#94A3B8" }}>
              {GPT_LIVE_ACCOUNT_LABEL}
            </Text>
          </View>

          {call.notice ? (
            <View
              className="mt-3 max-w-full rounded-xl px-3.5 py-2"
              style={{
                backgroundColor: "rgba(251, 191, 36, 0.14)",
                borderWidth: 1,
                borderColor: "rgba(251, 191, 36, 0.34)",
              }}
            >
              <Text
                className="text-center text-xs font-t3-medium"
                numberOfLines={2}
                style={{ color: "#FDE68A" }}
              >
                {call.notice}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Bottom: tappable task status above round Mute / Interrupt / End controls */}
      <View className="w-full max-w-[440px] self-center gap-5 px-5 pb-2 pt-2">
        <TaskStatusPill taskStatus={props.taskStatus} onPress={props.onMinimize} surface="focus" />
        <LiveVoiceRoundControls
          phase={call.phase}
          muted={call.muted}
          onToggleMute={call.toggleMute}
          onInterrupt={call.interrupt}
          onEnd={call.end}
          onRetry={props.onRetry}
        />
      </View>
    </Animated.View>
  );
}

/**
 * Compact mint-ink Dock above the composer: horizontal audio bars, status, timer,
 * live caption, controls, and expand / transcript buttons.
 */
export function LiveVoiceDock(props: {
  readonly call: LiveVoiceCall;
  readonly captionPulse: number;
  readonly onExpand: () => void;
  readonly onOpenTranscript: () => void;
  readonly onRetry: () => void;
}) {
  const gt = useGT();
  const resolveMessage = useMessages();
  const { call } = props;
  const latest = liveVoiceLatestCaption(call.entries);
  const statusLabel = liveVoiceStatusLabel(call.phase, call.muted, resolveMessage);
  const dotColor = statusDotColor(call.phase, call.muted);

  const captionBody =
    call.phase === "error"
      ? (call.error ?? gt`Live voice disconnected.`)
      : call.notice
        ? call.notice
        : latest
          ? `${liveVoiceSpeakerLabel(latest.role, resolveMessage)}: ${latest.text}`
          : GPT_LIVE_ACCOUNT_LABEL;

  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      exiting={FadeOut.duration(120)}
      className="shrink-0 px-3 pb-2"
    >
      <View
        className="gap-2.5 rounded-[22px] px-3.5 py-3"
        style={{
          backgroundColor: "#0B1F1C",
          borderWidth: 1,
          borderColor:
            call.phase === "error" ? "rgba(248, 113, 113, 0.42)" : "rgba(52, 211, 153, 0.28)",
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.22,
          shadowRadius: 12,
          elevation: 6,
        }}
      >
        {/* Top row: audio bars + status + timer + transcript & expand buttons */}
        <View className="flex-row items-center gap-2.5">
          <LiveVoiceAudioBars
            phase={call.phase}
            muted={call.muted}
            captionPulse={props.captionPulse}
            height={16}
            barCount={8}
          />
          <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
            <View
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: dotColor }}
            />
            <Text
              className="shrink text-xs font-t3-semibold"
              numberOfLines={1}
              style={{ color: "#ECFEF7" }}
            >
              {statusLabel}
            </Text>
            {call.phase !== "error" ? (
              <TabularTimer seconds={call.elapsed} color="#86C5B5" />
            ) : null}
          </View>

          <View className="shrink-0 flex-row items-center gap-1">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Open live transcript`}
              onPress={() => {
                void Haptics.selectionAsync();
                props.onOpenTranscript();
              }}
              className="h-8 w-8 items-center justify-center rounded-full active:opacity-75"
              style={{ backgroundColor: "rgba(94, 234, 212, 0.12)" }}
            >
              <TranscriptIcon color="#A7F3D0" size={15} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Expand to focus view`}
              onPress={() => {
                void Haptics.selectionAsync();
                props.onExpand();
              }}
              className="h-8 w-8 items-center justify-center rounded-full active:opacity-75"
              style={{ backgroundColor: "rgba(94, 234, 212, 0.12)" }}
            >
              <ExpandIcon color="#A7F3D0" size={15} />
            </Pressable>
          </View>
        </View>

        {/* Live caption / notice / error line */}
        <Text
          accessibilityRole={call.phase === "error" ? "alert" : undefined}
          className="text-xs leading-[18px]"
          numberOfLines={2}
          ellipsizeMode="head"
          style={{
            color:
              call.phase === "error"
                ? "#FCA5A5"
                : call.notice
                  ? "#FDE68A"
                  : latest
                    ? "#D1FAE5"
                    : "#86C5B5",
          }}
        >
          {captionBody}
        </Text>

        {/* Controls row */}
        <LiveVoiceDockControls
          phase={call.phase}
          muted={call.muted}
          onToggleMute={call.toggleMute}
          onInterrupt={call.interrupt}
          onEnd={call.end}
          onRetry={props.onRetry}
        />
      </View>
    </Animated.View>
  );
}

/**
 * Transcript bottom sheet: timestamps + You/GPT-Live entries kept separate from thread work,
 * tappable task status, speaking bars, and the same Mute / Interrupt / End controls.
 */
export function LiveVoiceTranscriptSheet(props: {
  readonly call: LiveVoiceCall;
  readonly taskStatus: LiveVoiceTaskStatus;
  readonly captionPulse: number;
  readonly onClose: () => void;
  readonly onExpandFocus: () => void;
  readonly onOpenThread: () => void;
  readonly onRetry: () => void;
}) {
  const gt = useGT();
  const resolveMessage = useMessages();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { call } = props;
  const statusLabel = liveVoiceStatusLabel(call.phase, call.muted, resolveMessage);
  const dotColor = statusDotColor(call.phase, call.muted);
  const keyedEntries = (() => {
    const counts = new Map<string, number>();
    return call.entries.map((entry) => {
      const base = `${entry.role}:${entry.seconds}`;
      const seen = (counts.get(base) ?? 0) + 1;
      counts.set(base, seen);
      return { key: `${base}:${seen}`, entry };
    });
  })();

  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(130)}
      className="flex-1 justify-end"
      style={{ backgroundColor: "rgba(2, 6, 23, 0.56)" }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`Close transcript sheet`}
        className="flex-1"
        onPress={props.onClose}
      />

      <Animated.View
        entering={SlideInDown.duration(220)}
        className="w-full max-w-[540px] self-center overflow-hidden rounded-t-[28px]"
        style={{
          maxHeight: Math.round(windowHeight * 0.84),
          minHeight: Math.min(420, Math.round(windowHeight * 0.56)),
          backgroundColor: "#0B1424",
          borderTopWidth: 1,
          borderLeftWidth: 1,
          borderRightWidth: 1,
          borderColor: "rgba(148, 163, 184, 0.18)",
          paddingBottom: Math.max(insets.bottom, 16),
        }}
      >
        {/* Drag handle */}
        <View className="items-center pb-1 pt-2.5">
          <View
            className="h-1 w-9 rounded-full"
            style={{ backgroundColor: "rgba(148, 163, 184, 0.35)" }}
          />
        </View>

        {/* Sheet header */}
        <View className="flex-row items-center justify-between gap-3 px-5 pb-3 pt-1">
          <View className="min-w-0 flex-1">
            <Text className="text-base font-t3-bold" style={{ color: "#F8FAFC" }}>
              <T>Live transcript</T>
            </Text>
            <Text className="mt-0.5 text-xs" numberOfLines={1} style={{ color: "#94A3B8" }}>
              {gt`Separate from thread work · ${{ account: GPT_LIVE_ACCOUNT_LABEL }}`}
            </Text>
          </View>

          <View className="shrink-0 flex-row items-center gap-1.5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Expand to focus view`}
              onPress={() => {
                void Haptics.selectionAsync();
                props.onExpandFocus();
              }}
              className="h-9 w-9 items-center justify-center rounded-full active:opacity-75"
              style={{ backgroundColor: "rgba(255, 255, 255, 0.08)" }}
            >
              <ExpandIcon color="#E2E8F0" size={16} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Close transcript`}
              onPress={() => {
                void Haptics.selectionAsync();
                props.onClose();
              }}
              className="h-9 w-9 items-center justify-center rounded-full active:opacity-75"
              style={{ backgroundColor: "rgba(255, 255, 255, 0.08)" }}
            >
              <SymbolView name="xmark" size={15} tintColor="#E2E8F0" type="monochrome" />
            </Pressable>
          </View>
        </View>

        {/* Task status strip (tappable to view thread work) */}
        <View className="px-5 pb-3">
          <TaskStatusPill
            taskStatus={props.taskStatus}
            onPress={props.onOpenThread}
            surface="sheet"
          />
        </View>

        {/* Transcript entries list */}
        <ScrollView
          ref={scrollRef}
          className="min-h-0 flex-1"
          onContentSizeChange={() => {
            if (call.entries.length > 0) scrollRef.current?.scrollToEnd({ animated: true });
          }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 4,
            paddingBottom: 16,
            gap: 12,
          }}
          showsVerticalScrollIndicator={false}
        >
          {keyedEntries.length === 0 ? (
            <View className="items-center justify-center py-10">
              <Text className="text-center text-sm leading-5" style={{ color: "#94A3B8" }}>
                <T>
                  Spoken captions appear here with timestamps. They stay separate from the thread’s
                  agent work.
                </T>
              </Text>
            </View>
          ) : (
            keyedEntries.map(({ key, entry }) => {
              const isUser = entry.role === "user";
              return (
                <View
                  key={key}
                  className="rounded-2xl px-3.5 py-2.5"
                  style={{
                    backgroundColor: isUser
                      ? "rgba(52, 211, 153, 0.09)"
                      : "rgba(139, 92, 246, 0.09)",
                    borderWidth: 1,
                    borderColor: isUser ? "rgba(52, 211, 153, 0.22)" : "rgba(167, 139, 250, 0.22)",
                  }}
                >
                  <View className="mb-1 flex-row items-center justify-between gap-2">
                    <Text
                      className="text-xs font-t3-bold"
                      style={{ color: isUser ? "#5EEAD4" : "#C4B5FD" }}
                    >
                      {liveVoiceSpeakerLabel(entry.role, resolveMessage)}
                    </Text>
                    <TabularTimer seconds={entry.seconds} color="#94A3B8" />
                  </View>
                  <Text selectable className="text-sm leading-5" style={{ color: "#F1F5F9" }}>
                    {entry.text}
                  </Text>
                </View>
              );
            })
          )}

          {call.notice ? (
            <View
              className="rounded-xl px-3.5 py-2.5"
              style={{
                backgroundColor: "rgba(251, 191, 36, 0.12)",
                borderWidth: 1,
                borderColor: "rgba(251, 191, 36, 0.3)",
              }}
            >
              <Text className="text-xs font-t3-medium" style={{ color: "#FDE68A" }}>
                {call.notice}
              </Text>
            </View>
          ) : null}

          {call.phase === "error" && call.error ? (
            <View
              className="rounded-xl px-3.5 py-2.5"
              style={{
                backgroundColor: "rgba(239, 68, 68, 0.14)",
                borderWidth: 1,
                borderColor: "rgba(248, 113, 113, 0.35)",
              }}
            >
              <Text
                accessibilityRole="alert"
                className="text-xs font-t3-medium"
                style={{ color: "#FCA5A5" }}
              >
                {call.error}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        {/* Footer: speaking bars + status + timer + same Mute / Interrupt / End controls */}
        <View
          className="gap-4 px-5 pt-3.5"
          style={{
            borderTopWidth: 1,
            borderTopColor: "rgba(148, 163, 184, 0.14)",
            backgroundColor: "#08101E",
          }}
        >
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-row items-center gap-2.5">
              <LiveVoiceAudioBars
                phase={call.phase}
                muted={call.muted}
                captionPulse={props.captionPulse}
                height={18}
                barCount={10}
              />
              <View className="h-2 w-2 rounded-full" style={{ backgroundColor: dotColor }} />
              <Text className="text-xs font-t3-semibold" style={{ color: "#F1F5F9" }}>
                {statusLabel}
              </Text>
            </View>
            <TabularTimer seconds={call.elapsed} color="#94A3B8" />
          </View>

          <LiveVoiceRoundControls
            phase={call.phase}
            muted={call.muted}
            onToggleMute={call.toggleMute}
            onInterrupt={call.interrupt}
            onEnd={call.end}
            onRetry={props.onRetry}
          />
        </View>
      </Animated.View>
    </Animated.View>
  );
}
