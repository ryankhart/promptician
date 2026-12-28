import {
  VoiceInputController,
  voiceInputBlocksSubmission,
  type VoiceDraftSnapshot,
  type VoiceInputControllerDependencies,
  type VoiceRecordingHandler,
  type VoiceInputPhase,
  type VoiceInputState,
} from "@t3tools/client-runtime/voice-input";

import { createEndOfSpeechDetector, type EndOfSpeechVerdict } from "./endOfSpeech";
import { normalizeVoiceInputDecibels, VOICE_WAVEFORM_SAMPLE_COUNT } from "./voiceInputMetering";
import { resolvePendingDictationSend } from "./voiceInputPresentation";

const VOICE_METERING_INTERVAL_MS = 80;
const NO_SPEECH_NOTE_MS = 2_500;
const IDLE_STATE: VoiceInputState = { phase: "idle", error: null, errorAction: null };
const SILENT_LEVELS: ReadonlyArray<number> = Array<number>(VOICE_WAVEFORM_SAMPLE_COUNT).fill(0);

export type VoiceInputTarget = {
  readonly ownerKey: string;
  readonly readCleanupContext?:
    | ((
        environmentId: string,
      ) => import("@t3tools/contracts/speech").SpeechCleanupContext | undefined)
    | undefined;
  readonly label?: string;
  /** Brings the draft being dictated into back on screen. */
  readonly open?: () => void;
  readonly readDraft: () => VoiceDraftSnapshot | null;
  readonly waitForDraft?: VoiceInputControllerDependencies["waitForDraft"];
  /** Editable drafts can change text during dictation, but a reset still invalidates the recording. */
  readonly readResetGeneration?: (() => number) | undefined;
  readonly commitDraft: VoiceInputControllerDependencies["commitDraft"];
  /** Hands-free: finish after a pause in speech, and give up (calling this) when nothing is said. */
  readonly onNoSpeech?: () => void;
  readonly recordingHandler?: VoiceRecordingHandler | null;
};

export type VoiceInputSnapshot = {
  readonly state: VoiceInputState;
  readonly ownerKey: string | null;
  readonly label: string | null;
  readonly elapsedSeconds: number;
  readonly focusedOwners: ReadonlySet<string>;
  /** A send waits for this dictation's transcript to reach the draft. */
  readonly sendQueued: boolean;
  /** The owner waiting for a transcript or recording before sending. */
  readonly pendingSendOwnerKey: string | null;
  /** The draft already held text when this recording began, so its meter must not cover it. */
  readonly draftHadText: boolean;
  readonly rawAudio: boolean;
};

export type VoiceRecordingSample = {
  readonly durationMillis: number;
  readonly metering: number | undefined;
};

export type VoiceInputSessionDependencies = Omit<
  VoiceInputControllerDependencies,
  | "readDraft"
  | "waitForDraft"
  | "commitDraft"
  | "onDraftCommitted"
  | "onStateChange"
  | "getRecordingHandler"
  | "canStart"
> & {
  readonly canStart: (rawAudio: boolean) => boolean;
  /** Reads the live recorder, or null when it is not capturing. */
  readonly sampleRecording: () => VoiceRecordingSample | null;
  /** Levels change every metering tick, so they bypass React state. */
  readonly publishAudioLevels: (levels: ReadonlyArray<number>) => void;
  /** Holds the screen awake while recording; returns the release. */
  readonly keepAwake: () => () => void;
  /** Tells the speaker without looking that audio is arriving, or that the app stopped taking speech. */
  readonly cueListening?: (listening: boolean) => void;
};

export function createVoiceInputTarget(
  ownerKey: string,
  readText: () => string | null,
  commitDraft: VoiceInputTarget["commitDraft"],
  selection: VoiceDraftSnapshot["selection"] | (() => VoiceDraftSnapshot["selection"]),
): VoiceInputTarget {
  return {
    ownerKey,
    readDraft: () => {
      const text = readText();
      if (text === null) return null;
      return {
        ownerKey,
        text,
        selection: typeof selection === "function" ? selection() : selection,
      };
    },
    commitDraft,
  };
}

/**
 * The app's single voice input: it owns the controller, the recording-only
 * side effects (keep-awake, metering) and publishes what the UI renders.
 */
export class VoiceInputSession {
  readonly controller: VoiceInputController;
  private readonly dependencies: VoiceInputSessionDependencies;
  private target: VoiceInputTarget | null = null;
  private nextTranscriptId = 0;
  private transcript: {
    id: number;
    text: string;
    rebase: NonNullable<Parameters<VoiceInputTarget["commitDraft"]>[2]>;
  } | null = null;
  private startRevision: string | number | null = null;
  private pendingSend: {
    readonly ownerKey: string;
    readonly send: () => void;
    committed: boolean;
  } | null = null;
  private snapshot: VoiceInputSnapshot = {
    state: IDLE_STATE,
    ownerKey: null,
    label: null,
    elapsedSeconds: 0,
    focusedOwners: new Set(),
    sendQueued: false,
    pendingSendOwnerKey: null,
    draftHadText: false,
    rawAudio: false,
  };
  private readonly listeners = new Set<() => void>();
  private audioLevels = SILENT_LEVELS;
  private releaseKeepAwake: (() => void) | null = null;
  private meteringInterval: ReturnType<typeof setInterval> | null = null;
  private endOfSpeech: ((level: number, recordedMs: number) => EndOfSpeechVerdict) | null = null;
  private listeningCued = false;
  private pendingSubmission: {
    readonly ownerKey: string;
    readonly submit: () => void;
    committed: boolean;
  } | null = null;
  private silenceTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(dependencies: VoiceInputSessionDependencies) {
    this.dependencies = dependencies;
    this.controller = new VoiceInputController({
      ...dependencies,
      retryFailedRecording: true,
      canStart: () => dependencies.canStart(this.snapshot.rawAudio),
      getRecordingHandler: () => this.target?.recordingHandler ?? null,
      onStateChange: (state) => this.handleStateChange(state),
      waitForDraft: (signal) => this.target?.waitForDraft?.(signal),
      readDraft: () => {
        const draft = this.target?.readDraft() ?? null;
        const revision = this.target?.readResetGeneration?.() ?? draft?.text;
        return revision === this.startRevision ? draft : null;
      },
      commitDraft: (text, selection, rebase) => {
        // Native events can outlive the hook that started the recording, including after navigation.
        if (rebase && this.target?.readResetGeneration) {
          this.transcript = { id: ++this.nextTranscriptId, text, rebase };
        }
        this.target?.commitDraft(text, selection, rebase);
      },
      onDraftCommitted: () => {
        if (this.pendingSend?.ownerKey === this.ownerKey) this.pendingSend.committed = true;
        if (this.pendingSubmission?.ownerKey === this.ownerKey) {
          this.pendingSubmission.committed = true;
        }
      },
    });
  }

  dictationEditFor(ownerKey: string | null) {
    const current = () =>
      ownerKey !== null &&
      this.ownerKey === ownerKey &&
      this.target?.readResetGeneration?.() === this.startRevision
        ? this.transcript
        : null;
    return {
      idFor: (value: string) => {
        const pending = current();
        return pending?.text === value ? pending.id : undefined;
      },
      rebase: (event: {
        value: string;
        selection: VoiceDraftSnapshot["selection"];
        dictationId?: number;
      }) => {
        const pending = current();
        if (!pending || !ownerKey) return;
        if (
          event.dictationId === undefined ||
          event.dictationId === pending.id ||
          pending.text !== this.target?.readDraft()?.text
        ) {
          this.transcript = null;
          return;
        }
        const result = pending.rebase(
          { ownerKey, text: event.value, selection: event.selection },
          "text" in event ? "paste" : undefined,
        );
        if (result.kind !== "commit") return;
        pending.text = result.text;
        return { value: result.text, selection: result.selection };
      },
    };
  }

  get ownerKey(): string | null {
    return this.target?.ownerKey ?? null;
  }

  get label(): string | null {
    return this.target?.label ?? null;
  }

  /** Talk mode's dictation, which ends itself after a pause and is sent as spoken. */
  get handsFree(): boolean {
    return this.target?.onNoSpeech !== undefined;
  }

  openDraft(): void {
    this.target?.open?.();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readCleanupContext(ownerKey: string, environmentId: string) {
    return this.target?.ownerKey === ownerKey
      ? this.target.readCleanupContext?.(environmentId)
      : undefined;
  }

  readonly getSnapshot = (): VoiceInputSnapshot => this.snapshot;

  setOwnerFocused(ownerKey: string, focused: boolean): void {
    // A draft the user left never sends on its own; its transcript still lands in it.
    const dropsSend = !focused && this.pendingSend?.ownerKey === ownerKey;
    if (dropsSend) this.pendingSend = null;
    if (this.snapshot.focusedOwners.has(ownerKey) === focused && !dropsSend) return;
    const focusedOwners = new Set(this.snapshot.focusedOwners);
    if (focused) focusedOwners.add(ownerKey);
    else focusedOwners.delete(ownerKey);
    this.publish({
      ...this.snapshot,
      focusedOwners,
      pendingSendOwnerKey: this.pendingSend?.ownerKey ?? null,
    });
  }

  cancel(ownerKey: string | null): void {
    if (ownerKey !== null && this.ownerKey === ownerKey) this.controller.cancel();
  }

  /** Finishes `ownerKey`'s dictation and calls `submit` once its transcript is in the draft. */
  queueSubmission(ownerKey: string, submit: () => void): boolean {
    if (
      this.ownerKey !== ownerKey ||
      this.handsFree ||
      this.pendingSubmission !== null ||
      !voiceInputBlocksSubmission(this.controller.currentState)
    ) {
      return false;
    }
    this.pendingSubmission = { ownerKey, submit, committed: false };
    this.publish({ ...this.snapshot, sendQueued: true });
    if (this.controller.currentState.phase === "recording") void this.controller.stop();
    return true;
  }

  // The first visible note starts the deadline. Moving between the composer and pill
  // must not restart it or announce the same result twice.
  showSilenceNote(): boolean {
    const { state } = this.snapshot;
    if (state.errorCode !== "no-speech" || this.silenceTimer !== undefined) return false;
    this.silenceTimer = setTimeout(() => {
      if (this.snapshot.state === state) this.controller.cancel();
    }, NO_SPEECH_NOTE_MS);
    return true;
  }

  retry(): Promise<void> {
    // A fresh recording needs the composer's current model and attachment limits.
    if (!this.target || this.target.recordingHandler || this.snapshot.state.phase !== "error")
      return Promise.resolve();
    return this.start(this.target);
  }

  /** Finish recording and send once the audio or transcript is in the owner's draft. */
  queueSend(ownerKey: string, send: () => void): boolean {
    const phase = this.controller.currentState.phase;
    if (
      this.ownerKey !== ownerKey ||
      this.pendingSend !== null ||
      (phase !== "recording" && phase !== "transcribing" && phase !== "post-processing")
    ) {
      return false;
    }
    this.pendingSend = { ownerKey, send, committed: false };
    this.publish({ ...this.snapshot, pendingSendOwnerKey: ownerKey });
    if (phase === "recording") void this.controller.stop();
    return true;
  }

  start(target: VoiceInputTarget): Promise<void> {
    const rawAudio = Boolean(target.recordingHandler);
    if (!this.dependencies.canStart(rawAudio)) return Promise.resolve();
    if (voiceInputBlocksSubmission(this.controller.currentState)) return Promise.resolve();
    this.pendingSend = null;
    this.transcript = null;
    this.target = target;
    const draft = target.readDraft();
    this.startRevision = target.readResetGeneration?.() ?? draft?.text ?? null;
    this.publish({
      ...this.snapshot,
      rawAudio,
      draftHadText: (draft?.text.trim().length ?? 0) > 0,
    });
    return this.controller.start();
  }

  dispose(): void {
    clearTimeout(this.silenceTimer);
    this.pendingSend = null;
    this.pendingSubmission = null;
    this.controller.dispose();
    this.stopRecordingActivity();
    this.listeners.clear();
  }

  private handleStateChange(state: VoiceInputState): void {
    if (this.silenceTimer !== undefined && this.snapshot.state !== state) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = undefined;
    }
    const previousPhase = this.snapshot.state.phase;
    let elapsedSeconds = this.snapshot.elapsedSeconds;
    if (state.phase !== previousPhase) {
      if (previousPhase === "recording") this.stopRecordingActivity();
      if (capturesAudio(state.phase)) {
        if (this.audioLevels.some((level) => level !== 0)) this.setAudioLevels(SILENT_LEVELS);
        elapsedSeconds = 0;
      }
    }
    // Cancelling, an error or a refused transcript leaves the queued send unsent.
    const pending = state.phase === "idle" ? this.pendingSubmission : null;
    if (!voiceInputBlocksSubmission(state)) this.pendingSubmission = null;
    const pendingSend = this.pendingSend;
    const sendStep = pendingSend
      ? resolvePendingDictationSend({
          phase: state.phase,
          committed: pendingSend.committed,
          sameOwner: pendingSend.ownerKey === this.ownerKey,
        })
      : null;
    if (sendStep === "send" || sendStep === "clear") this.pendingSend = null;
    if (state.phase === "idle" && this.target?.recordingHandler) this.target = null;
    this.publish({
      ...this.snapshot,
      state,
      rawAudio: Boolean(this.target?.recordingHandler),
      ownerKey: this.ownerKey,
      label: this.label,
      elapsedSeconds,
      sendQueued: this.pendingSubmission !== null,
      pendingSendOwnerKey: this.pendingSend?.ownerKey ?? null,
    });
    if (pending?.committed) pending.submit();
    if (sendStep === "send") pendingSend?.send();
    if (state.phase === "recording" && previousPhase !== "recording") {
      this.startRecordingActivity();
    } else if (previousPhase === "recording" && state.phase !== "recording" && this.listeningCued) {
      this.listeningCued = false;
      this.dependencies.cueListening?.(false);
    }
  }

  private startRecordingActivity(): void {
    this.releaseKeepAwake = this.dependencies.keepAwake();
    this.endOfSpeech = this.target?.onNoSpeech ? createEndOfSpeechDetector() : null;
    this.sampleRecording();
    this.meteringInterval = setInterval(() => this.sampleRecording(), VOICE_METERING_INTERVAL_MS);
  }

  private stopRecordingActivity(): void {
    if (this.meteringInterval !== null) clearInterval(this.meteringInterval);
    this.meteringInterval = null;
    this.endOfSpeech = null;
    this.releaseKeepAwake?.();
    this.releaseKeepAwake = null;
  }

  private sampleRecording(): void {
    if (this.controller.currentState.phase !== "recording") return;
    const sample = this.dependencies.sampleRecording();
    if (!sample) return;
    // Android's recorder starts the microphone after record() returns; cue once audio arrives.
    if (!this.listeningCued && sample.durationMillis > 0) {
      this.listeningCued = true;
      this.dependencies.cueListening?.(true);
    }

    const level = normalizeVoiceInputDecibels(sample.metering);
    if (level !== 0 || this.audioLevels.some((sample) => sample !== 0)) {
      this.setAudioLevels([...this.audioLevels.slice(1), level]);
    }

    const elapsedSeconds = Math.max(0, Math.floor(sample.durationMillis / 1_000));
    if (elapsedSeconds !== this.snapshot.elapsedSeconds) {
      this.publish({ ...this.snapshot, elapsedSeconds });
    }

    const verdict = this.endOfSpeech?.(level, sample.durationMillis) ?? "listening";
    if (verdict === "finished") {
      void this.controller.stop();
    } else if (verdict === "no-speech") {
      const onNoSpeech = this.target?.onNoSpeech;
      this.controller.cancel();
      onNoSpeech?.();
    }
  }

  private setAudioLevels(levels: ReadonlyArray<number>): void {
    this.audioLevels = levels;
    this.dependencies.publishAudioLevels(levels);
  }

  private publish(snapshot: VoiceInputSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}

function capturesAudio(phase: VoiceInputPhase): boolean {
  return phase === "preparing" || phase === "recording";
}
