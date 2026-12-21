import type { LiveVoiceCall } from "@t3tools/client-runtime/live-voice";
import { useGT, useMessages } from "gt-react";
import {
  HandIcon,
  Maximize2Icon,
  MicIcon,
  MicOffIcon,
  PanelRightIcon,
  PhoneOffIcon,
  RotateCwIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { ComposerBanner } from "../chat/ComposerBanner";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { LiveVoiceBars } from "./LiveVoiceVisuals";
import {
  formatLiveVoiceDuration,
  resolveLiveVoiceCaption,
  resolveLiveVoicePhaseLabel,
} from "./liveVoicePresentation";

export function LiveVoiceDock({ call }: { readonly call: LiveVoiceCall }) {
  const gt = useGT();
  const messages = useMessages();
  const isError = call.phase === "error";
  const canInterrupt = call.phase === "speaking";
  const phaseLabel = resolveLiveVoicePhaseLabel(call.phase, call.muted, messages);
  const caption = resolveLiveVoiceCaption(call, messages);
  const captionText = !isError && caption.isPlaceholder && call.notice ? call.notice : caption.text;

  return (
    <ComposerBanner.Attachment className="transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none">
      <ComposerBanner.Root
        role="region"
        aria-label={gt`Live voice dock`}
        data-live-voice-view="dock"
        variant={isError ? "error" : "default"}
        className={cn(!isError && "live-voice-dock-surface")}
      >
        <div className="flex min-h-7 w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 px-2 py-0.5 sm:flex-nowrap sm:px-2.5">
          <div className="flex shrink-0 items-center gap-2">
            <LiveVoiceBars phase={call.phase} muted={call.muted} />
            <span
              className={cn(
                "text-xs font-semibold tracking-tight",
                isError ? "text-destructive-foreground" : "text-voice-mint-ink",
              )}
            >
              {phaseLabel}
            </span>
            <span
              aria-hidden
              className={cn(
                "text-xs",
                isError ? "text-destructive-foreground/45" : "text-voice-mint-ink/35",
              )}
            >
              ·
            </span>
            <span
              className={cn(
                "text-xs font-medium tabular-nums",
                isError ? "text-destructive-foreground/80" : "text-voice-mint-ink/75",
              )}
            >
              {formatLiveVoiceDuration(call.elapsed)}
            </span>
          </div>

          <p
            aria-live="polite"
            className={cn(
              "order-last min-w-0 basis-full truncate text-xs sm:order-none sm:basis-auto sm:flex-1",
              isError
                ? "text-destructive-foreground"
                : caption.isPlaceholder
                  ? "text-voice-mint-ink/65"
                  : "text-voice-mint-ink/90",
            )}
          >
            {caption.speaker === "user" ? (
              <span className="me-1 font-medium text-voice-mint">{gt`You:`}</span>
            ) : null}
            {captionText}
          </p>

          <div className="ms-auto flex shrink-0 items-center gap-1">
            {isError ? (
              <DockIconButton label={gt`Retry live voice`} onClick={() => call.start("dock")}>
                <RotateCwIcon />
              </DockIconButton>
            ) : (
              <>
                <DockIconButton
                  label={call.muted ? gt`Unmute microphone` : gt`Mute microphone`}
                  variant={call.muted ? "secondary" : "ghost"}
                  pressed={call.muted}
                  onClick={call.toggleMute}
                >
                  {call.muted ? <MicOffIcon /> : <MicIcon />}
                </DockIconButton>
                <DockIconButton
                  label={gt`Interrupt`}
                  disabled={!canInterrupt}
                  onClick={call.interrupt}
                >
                  <HandIcon />
                </DockIconButton>
              </>
            )}
            <DockIconButton
              label={gt`Open live transcript`}
              onClick={() => call.setView("transcript")}
            >
              <PanelRightIcon />
            </DockIconButton>
            <DockIconButton label={gt`Expand live voice`} onClick={() => call.setView("focus")}>
              <Maximize2Icon />
            </DockIconButton>
            <DockIconButton label={gt`End live voice`} variant="destructive" onClick={call.end}>
              <PhoneOffIcon />
            </DockIconButton>
          </div>
        </div>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}

function DockIconButton({
  label,
  variant = "ghost",
  disabled = false,
  pressed,
  onClick,
  children,
}: {
  readonly label: string;
  readonly variant?: "ghost" | "secondary" | "destructive";
  readonly disabled?: boolean;
  readonly pressed?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            variant={variant}
            aria-label={label}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={onClick}
          >
            {children}
          </Button>
        }
      />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}
