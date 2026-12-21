import { voiceWave, type LiveVoiceCall } from "@t3tools/client-runtime/live-voice";
import { cn } from "~/lib/utils";

type VisualProps = Pick<LiveVoiceCall, "phase" | "muted"> & { readonly className?: string };

export function LiveVoiceWave({ phase, muted, className }: VisualProps) {
  const quiet = muted || phase === "error";
  return (
    <svg
      aria-hidden
      viewBox="0 0 700 180"
      fill="none"
      preserveAspectRatio="none"
      className={cn(
        "h-36 w-full max-w-4xl transition-[transform,opacity] duration-300 sm:h-52 motion-reduce:transition-none",
        quiet ? "scale-y-30 opacity-45" : phase !== "speaking" && "scale-y-65",
        className,
      )}
    >
      <defs>
        <linearGradient id="voice-ribbon">
          <stop stopColor="var(--color-voice-wave-blue)" stopOpacity="0" />
          <stop offset=".23" stopColor="var(--color-voice-wave-cyan)" />
          <stop offset=".43" stopColor="var(--color-voice-wave-mint)" />
          <stop offset=".6" stopColor="var(--color-voice-wave-periwinkle)" />
          <stop offset=".77" stopColor="var(--color-voice-wave-violet)" />
          <stop offset="1" stopColor="var(--color-voice-wave-indigo)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {voiceWave().map(({ path, opacity }) => (
        <path key={path} d={path} stroke="url(#voice-ribbon)" opacity={opacity} />
      ))}
    </svg>
  );
}

export function LiveVoiceBars({
  phase,
  muted,
  tone = "mint",
  className,
}: VisualProps & { readonly tone?: "mint" | "focus" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-5 items-center gap-0.5",
        tone === "focus" ? "text-voice-mint-glow" : "text-voice-mint",
        className,
      )}
    >
      {[6, 12, 18, 9, 16, 11, 5].map((height) => (
        <span
          key={height}
          className="w-0.5 rounded-full bg-current transition-[height] motion-reduce:transition-none"
          style={{ height: muted ? 3 : phase === "speaking" ? height : height * 0.55 }}
        />
      ))}
    </span>
  );
}
