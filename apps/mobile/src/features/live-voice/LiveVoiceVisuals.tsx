import { memo } from "react";
import { View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { voiceWave } from "@t3tools/client-runtime/live-voice";
import type { LiveVoicePhase } from "./liveVoicePresentation";

interface VisualProps {
  readonly phase: LiveVoicePhase;
  readonly muted: boolean;
  readonly captionPulse: number;
}

const Ribbon = memo(function Ribbon() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 700 180" preserveAspectRatio="none" fill="none">
      <Defs>
        <LinearGradient id="voiceRibbon" x1="0%" x2="100%" y1="0%" y2="0%">
          <Stop offset="0" stopColor="#5999ff" stopOpacity="0" />
          <Stop offset="23%" stopColor="#59bfff" />
          <Stop offset="43%" stopColor="#72ffde" />
          <Stop offset="60%" stopColor="#789cff" />
          <Stop offset="77%" stopColor="#bc84ff" />
          <Stop offset="1" stopColor="#9551ff" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      {voiceWave().map(({ path, opacity }) => (
        <Path key={path} d={path} stroke="url(#voiceRibbon)" strokeWidth={1.35} opacity={opacity} />
      ))}
    </Svg>
  );
});
export function FocusWaveVisualizer({ phase, muted }: VisualProps) {
  const quiet = muted || phase === "error";
  return (
    <View
      style={{
        width: "100%",
        height: 148,
        opacity: quiet ? 0.48 : 1,
        transform: [{ scaleY: quiet ? 0.25 : phase === "speaking" ? 1 : 0.6 }],
      }}
    >
      <Ribbon />
    </View>
  );
}
export function LiveVoiceAudioBars({
  phase,
  muted,
  captionPulse,
  height = 18,
  barCount = 8,
  color = "#76e3ce",
}: VisualProps & {
  readonly height?: number;
  readonly barCount?: number;
  readonly color?: string;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3, height }}>
      {[0.32, 0.58, 0.97, 0.42, 0.78, 0.92, 0.61, 0.28, 0.52, 0.35]
        .slice(0, barCount)
        .map((weight) => (
          <View
            key={weight}
            style={{
              backgroundColor: color,
              borderRadius: 2,
              width: 3,
              height: muted
                ? 3
                : height *
                  weight *
                  (phase === "speaking" ? 0.9 + 0.1 * Math.sin(captionPulse * weight) : 0.55),
            }}
          />
        ))}
    </View>
  );
}
