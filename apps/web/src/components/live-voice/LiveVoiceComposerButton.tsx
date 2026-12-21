import type { LiveVoiceCall } from "@t3tools/client-runtime/live-voice";
import { useGT } from "gt-react";
import { AudioLinesIcon } from "lucide-react";
import type { PointerEvent } from "react";

import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const keepFocus = (event: PointerEvent) => event.preventDefault();

export function LiveVoiceComposerButton({
  call,
  disabled = false,
}: {
  readonly call: LiveVoiceCall;
  readonly disabled?: boolean;
}) {
  const gt = useGT();
  const isActive =
    call.phase === "connecting" || call.phase === "listening" || call.phase === "speaking";
  const label = isActive ? gt`Open live voice` : gt`Start live voice`;

  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          type="button"
          size="icon-sm"
          variant={isActive ? "secondary" : "ghost"}
          aria-label={label}
          aria-pressed={isActive || undefined}
          data-live-voice-launch="true"
          disabled={disabled}
          onPointerDown={keepFocus}
          onClick={() => {
            if (disabled) return;
            if (isActive) {
              call.setView(call.view === "dock" ? "focus" : "dock");
              return;
            }
            call.start("dock");
          }}
          className="shrink-0"
        >
          <AudioLinesIcon />
        </Button>
      }
    />
  );
}
