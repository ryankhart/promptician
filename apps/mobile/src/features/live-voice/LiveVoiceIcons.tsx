import Svg, { Line, Path, Rect } from "react-native-svg";

interface IconProps {
  readonly color: string;
  readonly size?: number;
}

/** 4-bar waveform glyph distinguishing live voice from microphone dictation. */
export function LiveVoiceWaveGlyph({ color, size = 20 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3.5} y={9.5} width={2.4} height={5} rx={1.2} fill={color} />
      <Rect x={8.5} y={5} width={2.4} height={14} rx={1.2} fill={color} />
      <Rect x={13.5} y={7.2} width={2.4} height={9.6} rx={1.2} fill={color} />
      <Rect x={18.5} y={9} width={2.4} height={6} rx={1.2} fill={color} />
    </Svg>
  );
}

export function MicIcon({ color, size = 22 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={9} y={3} width={6} height={11} rx={3} stroke={color} strokeWidth={2} />
      <Path
        d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MicOffIcon({ color, size = 22 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 5.5a3 3 0 0 1 6 0V11m-.4 3.4A3 3 0 0 1 9 11V9"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M5.5 11a6.5 6.5 0 0 0 10.6 5M18.5 11c0 .9-.2 1.8-.5 2.6M12 17.5V21M9 21h6"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line x1={4} y1={4} x2={20} y2={20} stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function InterruptIcon({ color, size = 22 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8.5 12V6.2a1.3 1.3 0 1 1 2.6 0V11m0-6.2a1.3 1.3 0 1 1 2.6 0V11m0-5a1.3 1.3 0 1 1 2.6 0v6.2m0-4a1.3 1.3 0 1 1 2.6 0v5.3c0 3.7-2.6 6.5-6.2 6.5-2.6 0-4.6-1.3-5.9-3.6L4.6 13.8a1.3 1.3 0 0 1 2.2-1.4L8.5 14"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function EndCallIcon({ color, size = 22 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.6 14.5c2.2-2.2 5.2-3.5 8.4-3.5s6.2 1.3 8.4 3.5c.6.6.6 1.5 0 2.1l-1.5 1.5a1.6 1.6 0 0 1-2.1.1l-2.1-1.6a1.4 1.4 0 0 1-.5-1.4l.2-1a9.8 9.8 0 0 0-4.8 0l.2 1a1.4 1.4 0 0 1-.5 1.4l-2.1 1.6a1.6 1.6 0 0 1-2.1-.1l-1.5-1.5a1.5 1.5 0 0 1 0-2.1Z"
        fill={color}
      />
    </Svg>
  );
}

export function TranscriptIcon({ color, size = 18 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 6h16M4 11h12M4 16h14M4 20h8"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function ExpandIcon({ color, size = 18 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MinimizeIcon({ color, size = 20 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 9l6 6 6-6"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function RetryIcon({ color, size = 18 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 11a8 8 0 1 0-2 5.3M20 4v7h-7"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
