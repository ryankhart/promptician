import type { LiveVoiceCall } from "@t3tools/client-runtime/live-voice";
import { useGT, useMessages } from "gt-react";
import {
  ChevronRightIcon,
  HandIcon,
  MicIcon,
  MicOffIcon,
  Minimize2Icon,
  PanelRightIcon,
  PhoneOffIcon,
  RotateCwIcon,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { LiveVoiceBars, LiveVoiceWave } from "./LiveVoiceVisuals";
import {
  LIVE_VOICE_PRODUCT_NAME,
  formatLiveVoiceDuration,
  resolveLiveVoiceCaption,
  resolveLiveVoicePhaseLabel,
  type LiveVoiceTaskStatus,
} from "./liveVoicePresentation";

export function LiveVoiceFocus({
  call,
  taskStatus,
}: {
  readonly call: LiveVoiceCall;
  readonly taskStatus: LiveVoiceTaskStatus;
}) {
  const gt = useGT();
  const messages = useMessages();
  const isError = call.phase === "error";
  const canInterrupt = call.phase === "speaking";
  const phaseLabel = resolveLiveVoicePhaseLabel(call.phase, call.muted, messages);
  const caption = resolveLiveVoiceCaption(call, messages);
  const { setView } = call;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to Escape while focus mode is mounted to minimize to Dock without ending the call
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setView("dock");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setView]);

  const taskDotClass =
    taskStatus.tone === "active"
      ? "bg-voice-mint-glow shadow-sm shadow-voice-mint-glow/60"
      : taskStatus.tone === "attention"
        ? "bg-voice-amber shadow-sm shadow-voice-amber/60"
        : taskStatus.tone === "done"
          ? "bg-voice-cyan"
          : "bg-voice-navy-muted/70";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={gt`Live voice focus view`}
      data-live-voice-view="focus"
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-voice-navy text-voice-navy-foreground"
    >
      <div aria-hidden className="live-voice-focus-backdrop pointer-events-none absolute inset-0" />

      <header className="live-voice-focus-header relative z-10 flex items-center justify-between gap-3 px-4 pb-2 sm:px-7">
        <div className="flex min-w-0 items-center gap-2.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 backdrop-blur-md">
          <LiveVoiceBars phase={call.phase} muted={call.muted} tone="focus" />
          <span className="text-xs font-medium text-voice-cyan-ink">{phaseLabel}</span>
          <span aria-hidden className="text-xs text-white/30">
            ·
          </span>
          <span className="text-xs text-voice-navy-muted tabular-nums">
            {formatLiveVoiceDuration(call.elapsed)}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => call.setView("transcript")}
            aria-label={gt`Open live transcript`}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-white/12 bg-white/6 px-3.5 text-xs font-medium text-voice-navy-foreground transition-colors hover:bg-white/12 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-voice-cyan"
          >
            <PanelRightIcon className="size-3.5 text-voice-cyan-ink" aria-hidden />
            <span className="hidden sm:inline">{gt`Transcript`}</span>
          </button>
          <button
            type="button"
            onClick={() => call.setView("dock")}
            aria-label={gt`Move live voice to dock`}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-white/12 bg-white/6 px-3.5 text-xs font-medium text-voice-navy-foreground transition-colors hover:bg-white/12 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-voice-cyan"
          >
            <Minimize2Icon className="size-3.5 text-voice-mint-glow" aria-hidden />
            <span className="hidden sm:inline">{gt`Dock`}</span>
          </button>
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-4 sm:px-10">
        <LiveVoiceWave phase={call.phase} muted={call.muted} />

        <div
          aria-live="polite"
          className="scrollbar-gutter-both mt-5 flex max-h-[30vh] w-full max-w-3xl flex-col items-center overflow-y-auto px-2 text-center"
        >
          {caption.speaker !== null ? (
            <span className="mb-2 text-xs font-medium text-voice-mint-glow/80">
              {caption.speaker === "user"
                ? gt({ context: "voice transcript speaker" })`You`
                : LIVE_VOICE_PRODUCT_NAME}
            </span>
          ) : null}
          <p
            className={cn(
              "text-2xl font-medium tracking-tight text-balance sm:text-3xl md:text-4xl md:leading-tight",
              isError
                ? "text-voice-end-ink"
                : caption.isPlaceholder
                  ? "text-voice-navy-muted/75"
                  : "text-white",
            )}
          >
            {caption.text}
          </p>
        </div>

        <p className="mt-5 text-xs font-medium tracking-wide text-voice-navy-muted/70 sm:text-sm">
          {gt`${{ product: LIVE_VOICE_PRODUCT_NAME }} · ${{ account: "ChatGPT Pro" }} account`}
        </p>

        {call.notice ? (
          <p className="mt-3 max-w-xl truncate rounded-full border border-voice-cyan/25 bg-voice-cyan/10 px-3.5 py-1 text-xs text-voice-cyan-ink/90">
            {call.notice}
          </p>
        ) : null}
      </main>

      <footer className="live-voice-focus-footer relative z-10 flex shrink-0 flex-col items-center gap-5 px-6 pt-2 sm:gap-6">
        <button
          type="button"
          data-live-voice-task-status="true"
          onClick={() => call.setView("dock")}
          aria-label={gt`Inspect thread task: ${{ status: taskStatus.label }}`}
          className="group inline-flex max-w-full cursor-pointer items-center gap-2.5 rounded-full border border-white/12 bg-white/6 px-4 py-2 text-left text-xs text-voice-navy-foreground backdrop-blur-md transition-colors hover:border-voice-cyan/35 hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-voice-cyan sm:text-sm"
        >
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", taskDotClass)} />
          <span className="max-w-[min(70vw,28rem)] truncate font-medium">{taskStatus.label}</span>
          {taskStatus.progress ? (
            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-2xs font-medium text-voice-cyan-ink tabular-nums">
              {taskStatus.progress}
            </span>
          ) : null}
          <ChevronRightIcon
            aria-hidden
            className="size-3.5 shrink-0 text-voice-navy-muted/75 transition-transform group-hover:translate-x-0.5"
          />
        </button>

        <div className="flex items-start justify-center gap-6 sm:gap-8">
          {isError ? (
            <FocusRoundControl
              label={gt`Try again`}
              tone="accent"
              onClick={() => call.start("focus")}
            >
              <RotateCwIcon className="size-5" aria-hidden />
            </FocusRoundControl>
          ) : (
            <>
              <FocusRoundControl
                label={call.muted ? gt`Unmute` : gt`Mute`}
                tone={call.muted ? "active" : "neutral"}
                pressed={call.muted}
                onClick={call.toggleMute}
              >
                {call.muted ? (
                  <MicOffIcon className="size-5" aria-hidden />
                ) : (
                  <MicIcon className="size-5" aria-hidden />
                )}
              </FocusRoundControl>
              <FocusRoundControl
                label={gt`Interrupt`}
                tone="accent"
                disabled={!canInterrupt}
                onClick={call.interrupt}
              >
                <HandIcon className="size-5" aria-hidden />
              </FocusRoundControl>
            </>
          )}
          <FocusRoundControl
            label={gt`End`}
            ariaLabel={gt`End live voice`}
            tone="end"
            onClick={call.end}
          >
            <PhoneOffIcon className="size-5" aria-hidden />
          </FocusRoundControl>
        </div>
      </footer>
    </div>
  );
}

function FocusRoundControl({
  label,
  ariaLabel,
  tone,
  disabled = false,
  pressed,
  onClick,
  children,
}: {
  readonly label: string;
  readonly ariaLabel?: string;
  readonly tone: "neutral" | "active" | "accent" | "end";
  readonly disabled?: boolean;
  readonly pressed?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        aria-label={ariaLabel ?? label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          "flex size-13 cursor-pointer items-center justify-center rounded-full border transition-[background-color,border-color,transform,opacity] active:scale-[0.96] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-voice-cyan disabled:pointer-events-none disabled:opacity-40 sm:size-14",
          tone === "neutral" &&
            "border-white/14 bg-white/10 text-white hover:border-white/24 hover:bg-white/16",
          tone === "active" &&
            "border-white bg-white text-voice-navy hover:bg-voice-navy-foreground",
          tone === "accent" &&
            "border-voice-cyan/35 bg-voice-cyan/18 text-voice-cyan-ink hover:border-voice-cyan/55 hover:bg-voice-cyan/28",
          tone === "end" &&
            "border-voice-end/60 bg-voice-end text-white shadow-lg shadow-voice-end/30 hover:bg-voice-end-hover",
        )}
      >
        {children}
      </button>
      <span className="text-xs font-medium text-voice-navy-muted/80">{label}</span>
    </div>
  );
}
