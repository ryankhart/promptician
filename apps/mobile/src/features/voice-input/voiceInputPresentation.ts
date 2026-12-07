import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { msg } from "gt-react-native";

import { m, type MessageResolver } from "../../i18n/messages";

export type VoiceComposerPresentation = {
  readonly leadingAction: "cancel" | null;
  readonly trailingAction: "mic" | "confirm";
  readonly showsSend: boolean;
  readonly statusKind: "active" | "error" | null;
  readonly statusLabel: string | null;
  readonly confirmationEnabled: boolean;
};

export function resolveVoiceComposerPresentation(
  state: VoiceInputState,
  elapsedSeconds: number,
  resolve: MessageResolver = m,
  /** Send was tapped: the words go out once they are in the draft. */
  sendQueued = false,
): VoiceComposerPresentation {
  switch (state.phase) {
    case "idle":
      return {
        leadingAction: null,
        trailingAction: "mic",
        showsSend: true,
        statusKind: null,
        statusLabel: null,
        confirmationEnabled: false,
      };
    case "error":
      return {
        leadingAction: null,
        trailingAction: "mic",
        showsSend: true,
        statusKind: "error",
        statusLabel: state.error,
        confirmationEnabled: false,
      };
    case "preparing":
      return {
        leadingAction: "cancel",
        trailingAction: "confirm",
        showsSend: false,
        statusKind: "active",
        statusLabel: resolve(msg({ context: "voice input status" })`Preparing`),
        confirmationEnabled: false,
      };
    case "recording": {
      const seconds = Math.max(0, Math.floor(elapsedSeconds));
      return {
        leadingAction: "cancel",
        trailingAction: "confirm",
        showsSend: false,
        statusKind: "active",
        statusLabel: resolve(
          msg`Recording ${{ time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` }}`,
        ),
        confirmationEnabled: true,
      };
    }
    case "post-processing":
      return {
        leadingAction: "cancel",
        trailingAction: "confirm",
        showsSend: false,
        statusKind: "active",
        statusLabel: sendQueued
          ? resolve(msg({ context: "voice input status" })`Cleaning up, then sending`)
          : resolve(msg({ context: "voice input status" })`Cleaning up`),
        // The checkmark skips the cleanup and keeps the quick-fixed transcript.
        confirmationEnabled: true,
      };
    case "transcribing":
      return {
        leadingAction: "cancel",
        trailingAction: "confirm",
        showsSend: false,
        statusKind: "active",
        statusLabel: sendQueued
          ? resolve(msg({ context: "voice input status" })`Transcribing, then sending`)
          : resolve(msg({ context: "voice input status" })`Transcribing`),
        confirmationEnabled: false,
      };
  }
}
