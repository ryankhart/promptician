import type { LiveVoiceCall } from "@t3tools/client-runtime/live-voice";
import { msg } from "gt-react";

import { mSource as m } from "gt-react";
import { type MessageResolver } from "~/i18n/messages";
import type { TaskListPlan } from "~/session-logic";

export const LIVE_VOICE_PRODUCT_NAME = "GPT-Live";

export interface LiveVoiceTaskStatus {
  readonly label: string;
  readonly progress: string | null;
  readonly tone: "active" | "attention" | "done" | "idle";
}

export interface LiveVoiceCaptionPresentation {
  readonly speaker: "user" | "assistant" | null;
  readonly text: string;
  readonly isPlaceholder: boolean;
}

export function formatLiveVoiceDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const remainder = whole % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function resolveLiveVoicePhaseLabel(
  phase: LiveVoiceCall["phase"],
  muted: boolean,
  resolve: MessageResolver = m,
): string {
  switch (phase) {
    case "connecting":
      return resolve(msg("Connecting…"));
    case "speaking":
      return resolve(msg({ context: "live voice call status" })`Speaking`);
    case "listening":
      return muted
        ? resolve(msg({ context: "live voice microphone status" })`Muted`)
        : resolve(msg({ context: "live voice call status" })`Listening`);
    case "error":
      return resolve(msg("Disconnected"));
    case "idle":
      return resolve(msg("Ready"));
  }
}

export function resolveLiveVoiceCaption(
  call: Pick<LiveVoiceCall, "phase" | "muted" | "error" | "entries">,
  resolve: MessageResolver = m,
): LiveVoiceCaptionPresentation {
  if (call.phase === "error") {
    return {
      speaker: null,
      text: call.error ?? resolve(msg("Live voice disconnected.")),
      isPlaceholder: false,
    };
  }
  const latest = call.entries.at(-1);
  if (latest && latest.text.trim().length > 0) {
    return {
      speaker: latest.role,
      text: latest.text,
      isPlaceholder: false,
    };
  }
  if (call.phase === "connecting") {
    return {
      speaker: null,
      text: resolve(msg`Connecting to ${{ product: "GPT-Live" }}…`),
      isPlaceholder: true,
    };
  }
  if (call.muted) {
    return {
      speaker: null,
      text: resolve(msg("Microphone muted")),
      isPlaceholder: true,
    };
  }
  return {
    speaker: null,
    text: resolve(msg("Listening…")),
    isPlaceholder: true,
  };
}

export function deriveLiveVoiceTaskStatus(input: {
  readonly taskList: TaskListPlan | null;
  readonly isWorking: boolean;
  readonly awaitingApproval: boolean;
  readonly awaitingInput: boolean;
  readonly threadTitle: string | null;
  readonly resolve?: MessageResolver;
}): LiveVoiceTaskStatus {
  const resolve = input.resolve ?? m;
  const totalSteps = input.taskList?.steps.length ?? 0;
  const completedSteps =
    input.taskList?.steps.filter((step) => step.status === "completed").length ?? 0;
  const progress = totalSteps > 0 ? `${completedSteps}/${totalSteps}` : null;

  if (input.awaitingApproval) {
    return {
      label: resolve(msg("Waiting for approval")),
      progress,
      tone: "attention",
    };
  }
  if (input.awaitingInput) {
    return {
      label: resolve(msg("Waiting for your input")),
      progress,
      tone: "attention",
    };
  }
  if (input.taskList && totalSteps > 0) {
    const current =
      input.taskList.steps.find((step) => step.status === "running") ??
      input.taskList.steps.find((step) => step.status === "pending");
    if (current) {
      return {
        label: current.text,
        progress,
        tone: input.isWorking || current.status === "running" ? "active" : "idle",
      };
    }
    return {
      label: resolve(msg("All tasks complete")),
      progress,
      tone: "done",
    };
  }
  if (input.isWorking) {
    return {
      label: resolve(msg("Working in thread…")),
      progress: null,
      tone: "active",
    };
  }
  const trimmedTitle = input.threadTitle?.trim();
  return {
    label: trimmedTitle || resolve(msg("Ready in thread")),
    progress: null,
    tone: "idle",
  };
}
