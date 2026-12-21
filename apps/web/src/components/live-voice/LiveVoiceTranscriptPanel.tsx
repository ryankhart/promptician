import type { LiveVoiceCall } from "@t3tools/client-runtime/live-voice";
import { useGT, useMessages } from "gt-react";
import {
  HandIcon,
  Maximize2Icon,
  MicIcon,
  MicOffIcon,
  Minimize2Icon,
  PhoneOffIcon,
  RotateCwIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";

import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { LiveVoiceBars } from "./LiveVoiceVisuals";
import {
  LIVE_VOICE_PRODUCT_NAME,
  formatLiveVoiceDuration,
  resolveLiveVoicePhaseLabel,
  type LiveVoiceTaskStatus,
} from "./liveVoicePresentation";

function buildTranscriptRows(entries: LiveVoiceCall["entries"]) {
  const seen = new Map<string, number>();
  return entries.map((entry) => {
    const base = `${entry.role}-${entry.seconds}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return { key: `${base}-${count}`, entry };
  });
}

export function LiveVoiceTranscriptPanel({
  call,
  taskStatus,
}: {
  readonly call: LiveVoiceCall;
  readonly taskStatus: LiveVoiceTaskStatus;
}) {
  const gt = useGT();
  const messages = useMessages();
  const endRef = useRef<HTMLDivElement | null>(null);
  const isError = call.phase === "error";
  const canInterrupt = call.phase === "speaking";
  const phaseLabel = resolveLiveVoicePhaseLabel(call.phase, call.muted, messages);
  const rows = buildTranscriptRows(call.entries);
  const entryCount = rows.length;
  const lastEntryText = rows.at(-1)?.entry.text ?? "";

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the live transcript scrolled to the latest caption as words stream in
  useEffect(() => {
    if (entryCount === 0 && lastEntryText.length === 0) return;
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [entryCount, lastEntryText]);

  const taskDotClass =
    taskStatus.tone === "active"
      ? "bg-voice-mint"
      : taskStatus.tone === "attention"
        ? "bg-warning"
        : taskStatus.tone === "done"
          ? "bg-success"
          : "bg-muted-foreground/50";

  const restartInTranscript = () => {
    call.start("dock");
    call.setView("transcript");
  };

  return (
    <>
      <button
        type="button"
        aria-label={gt`Move live voice to dock`}
        onClick={() => call.setView("dock")}
        className="fixed inset-0 z-39 bg-black/35 backdrop-blur-xs lg:hidden"
      />
      <aside
        aria-label={gt`Live voice transcript`}
        data-live-voice-view="transcript"
        className="fixed inset-y-0 right-0 z-40 flex w-[min(92vw,24rem)] flex-col border-s border-border bg-background shadow-2xl wco:mt-(--workspace-topbar-height) wco:h-[calc(100%-var(--workspace-topbar-height))] lg:static lg:z-auto lg:h-full lg:w-88 lg:shrink-0 lg:shadow-none lg:wco:mt-0 lg:wco:h-full xl:w-96"
      >
        <header className="flex h-(--workspace-topbar-height) shrink-0 items-center justify-between gap-2 border-b border-border px-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <LiveVoiceBars phase={call.phase} muted={call.muted} />
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-foreground">
                {LIVE_VOICE_PRODUCT_NAME}
              </span>
              <span aria-hidden className="text-xs text-muted-foreground/50">
                ·
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatLiveVoiceDuration(call.elapsed)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={gt`Expand live voice`}
                    onClick={() => call.setView("focus")}
                  >
                    <Maximize2Icon />
                  </Button>
                }
              />
              <TooltipPopup>{gt`Expand live voice`}</TooltipPopup>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={gt`Move live voice to dock`}
                    onClick={() => call.setView("dock")}
                  >
                    <Minimize2Icon />
                  </Button>
                }
              />
              <TooltipPopup>{gt`Move to dock`}</TooltipPopup>
            </Tooltip>
          </div>
        </header>

        <div
          data-live-voice-transcript-task="true"
          className="shrink-0 border-b border-border/80 bg-muted/30 px-3.5 py-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
              {gt`Thread task`}
            </span>
            {taskStatus.progress ? (
              <Badge variant="secondary" size="sm">
                {taskStatus.progress}
              </Badge>
            ) : null}
          </div>
          <div className="mt-1 flex min-w-0 items-center gap-2">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", taskDotClass)} />
            <span className="min-w-0 truncate text-xs font-medium text-foreground">
              {taskStatus.label}
            </span>
          </div>
          {call.notice ? (
            <p className="mt-1 truncate text-xs text-muted-foreground">{call.notice}</p>
          ) : null}
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-border/50 px-3.5 py-1.5 text-2xs text-muted-foreground">
            {gt`Voice transcript · Separate from thread work`}
          </div>

          <ScrollArea scrollFade className="min-h-0 flex-1">
            <div className="flex flex-col gap-3.5 px-3.5 py-3.5">
              {rows.length === 0 && !isError ? (
                <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center">
                  <p className="text-sm font-medium text-foreground/85">
                    {call.phase === "connecting"
                      ? gt`Connecting to ${{ product: LIVE_VOICE_PRODUCT_NAME }}…`
                      : call.muted
                        ? gt`Microphone muted`
                        : gt`Listening for voice…`}
                  </p>
                  <p className="max-w-64 text-xs text-muted-foreground">
                    {gt`Spoken captions appear here with timestamps, separate from thread work.`}
                  </p>
                </div>
              ) : null}

              {rows.map(({ key, entry }) => {
                const isAssistant = entry.role === "assistant";
                return (
                  <article
                    key={key}
                    data-live-voice-entry={entry.role}
                    className={cn(
                      "flex flex-col gap-1 border-s-2 ps-3",
                      isAssistant ? "border-voice-mint/55" : "border-border",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "text-xs font-semibold",
                          isAssistant ? "text-voice-mint" : "text-foreground/85",
                        )}
                      >
                        {isAssistant
                          ? LIVE_VOICE_PRODUCT_NAME
                          : gt({ context: "voice transcript speaker" })`You`}
                      </span>
                      <time className="text-2xs text-muted-foreground tabular-nums">
                        {formatLiveVoiceDuration(entry.seconds)}
                      </time>
                    </div>
                    <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground/90">
                      {entry.text}
                    </p>
                  </article>
                );
              })}

              {isError ? (
                <div
                  role="alert"
                  className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/8 p-3 text-xs text-destructive-foreground"
                >
                  <p className="font-medium">{call.error ?? gt`Live voice disconnected.`}</p>
                  <div>
                    <Button type="button" size="xs" variant="outline" onClick={restartInTranscript}>
                      <RotateCwIcon />
                      {gt`Try again`}
                    </Button>
                  </div>
                </div>
              ) : null}

              <div ref={endRef} />
            </div>
          </ScrollArea>
        </div>

        <footer className="live-voice-transcript-footer flex shrink-0 flex-col gap-2.5 border-t border-border bg-background px-3.5 pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LiveVoiceBars phase={call.phase} muted={call.muted} />
              <span className="text-xs font-medium text-foreground">{phaseLabel}</span>
            </div>
            <span className="text-2xs text-muted-foreground">
              {gt`${{ account: "ChatGPT Pro" }} account`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isError ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={restartInTranscript}
                className="flex-1"
              >
                <RotateCwIcon />
                {gt`Try again`}
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant={call.muted ? "secondary" : "outline"}
                  aria-pressed={call.muted}
                  onClick={call.toggleMute}
                  className="flex-1"
                >
                  {call.muted ? <MicOffIcon /> : <MicIcon />}
                  {call.muted ? gt`Unmute` : gt`Mute`}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canInterrupt}
                  onClick={call.interrupt}
                  className="flex-1"
                >
                  <HandIcon />
                  {gt`Interrupt`}
                </Button>
              </>
            )}
            <Button
              type="button"
              size="sm"
              variant="destructive"
              aria-label={gt`End live voice`}
              onClick={call.end}
            >
              <PhoneOffIcon />
              {gt`End`}
            </Button>
          </div>
        </footer>
      </aside>
    </>
  );
}
