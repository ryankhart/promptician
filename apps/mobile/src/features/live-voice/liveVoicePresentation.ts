import type { LiveVoiceCall } from "@t3tools/client-runtime/live-voice";
import { mSource, msg, part, plural } from "gt-react-native";

import type { MessageResolver } from "../../i18n/messages";

export type LiveVoiceView = LiveVoiceCall["view"];
export type LiveVoicePhase = LiveVoiceCall["phase"];
export type LiveVoiceCaption = LiveVoiceCall["entries"][number];

export interface LiveVoiceTaskStatus {
  readonly label: string;
  readonly detail: string | null;
  readonly tone: "idle" | "working" | "attention";
}

export function isLiveVoiceCallActive(phase: LiveVoicePhase): boolean {
  return phase === "connecting" || phase === "listening" || phase === "speaking";
}

export function isLiveVoiceOverlayVisible(phase: LiveVoicePhase): boolean {
  return phase !== "idle";
}

export function formatLiveVoiceDuration(seconds: number): string {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function liveVoiceStatusLabel(
  phase: LiveVoicePhase,
  muted: boolean,
  resolve: MessageResolver = mSource,
): string {
  if (phase === "error") return resolve(msg("Voice error"));
  if (phase === "connecting") return resolve(msg("Connecting…"));
  if (phase === "idle") return resolve(msg("Ready"));
  if (muted) return resolve(msg("Muted"));
  if (phase === "speaking") return resolve(msg("Speaking"));
  return resolve(msg("Listening"));
}

export function liveVoiceLatestCaption(entries: LiveVoiceCall["entries"]): LiveVoiceCaption | null {
  return entries.at(-1) ?? null;
}

export function liveVoiceSpeakerLabel(
  role: LiveVoiceCaption["role"],
  resolve: MessageResolver = mSource,
): string {
  return role === "user" ? resolve(msg("You")) : "GPT-Live";
}

export function resolveLiveVoiceTaskStatus(
  input: {
    readonly threadTitle: string;
    readonly activeThreadBusy: boolean;
    readonly isCompacting: boolean;
    readonly hasPendingApproval: boolean;
    readonly hasPendingUserInput: boolean;
    readonly pendingBackgroundTaskCount: number;
    readonly queuedCount: number;
  },
  resolve: MessageResolver = mSource,
): LiveVoiceTaskStatus {
  const title = input.threadTitle.trim() || resolve(msg("New thread"));
  if (input.hasPendingApproval) {
    return {
      label: resolve(msg("Approval needed")),
      detail: title,
      tone: "attention",
    };
  }
  if (input.hasPendingUserInput) {
    return {
      label: resolve(msg("Question waiting")),
      detail: title,
      tone: "attention",
    };
  }
  if (input.isCompacting) {
    return {
      label: resolve(msg("Compacting context")),
      detail: title,
      tone: "working",
    };
  }
  if (input.activeThreadBusy) {
    return {
      label: resolve(msg("Agent working")),
      detail: title,
      tone: "working",
    };
  }
  if (input.pendingBackgroundTaskCount > 0) {
    return {
      label: resolve(msg("Background work running")),
      detail: title,
      tone: "working",
    };
  }
  if (input.queuedCount > 0) {
    return {
      label: resolve(
        msg`${plural(
          { count: input.queuedCount },
          {
            one: part`${{ count: input.queuedCount }} queued message`,
            other: part`${{ count: input.queuedCount }} queued messages`,
          },
        )}`,
      ),
      detail: title,
      tone: "working",
    };
  }
  return {
    label: title,
    detail: resolve(msg("Thread idle")),
    tone: "idle",
  };
}
