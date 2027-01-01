import { useMessages } from "gt-react-native";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { useAtomValue } from "@effect/atom-react";
import { AudioModule, RecordingPresets, type RecordingStatus } from "expo-audio";
import { File } from "expo-file-system";
import * as Haptics from "expo-haptics";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useCallback, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import * as Effect from "effect/Effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { makeMutable } from "react-native-reanimated";

import {
  type MicrophoneEntry,
  microphoneOrder,
  preferredMicrophoneInput,
  rememberMicrophones,
} from "../../lib/microphonePriority";
import { getLocalVoiceTranscriber, subscribeLiveTranscript } from "../../native/voiceTranscription";
import { createVoiceRecorder, setRecordingFocus } from "../../native/voiceRecorder";
import { appAtomRegistry } from "../../state/atom-registry";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { getComposerDraftSnapshot, setComposerDraftText } from "../../state/use-composer-drafts";
import { getNativeShowcaseScene } from "../showcase/nativeShowcaseScene";
import {
  postProcessEnvironmentTranscript,
  resolveVoiceInputState,
  voiceInputBlocksSubmission,
  type VoiceTranscriber,
} from "@t3tools/client-runtime/voice-input";
import { createDictationPostProcess, withDictationTidy } from "./dictationPipeline";
import { resolveDictationStyle, type DictationStyle } from "./dictationStyle";
import { setLiveDictationText } from "./liveDictationText";
import { createLazyVoiceRecorder } from "./lazyVoiceRecorder";
import { VOICE_WAVEFORM_SAMPLE_COUNT } from "./voiceInputMetering";
import { createVoiceInputTarget, VoiceInputSession } from "./voiceInputSession";
import { createVoiceRecordingPermission } from "./voiceRecordingPermission";
import {
  cloudVoiceKeysAtom,
  dictationCleanupConnectionAtom,
  runSpeech,
  disconnectedVoiceDestinationAtom,
  voiceGrantAtom,
  voiceGrantLoadedAtom,
  voiceRouteAtom,
  voiceSpeechStatusAtom,
} from "./voiceDestination";
import { subscribeAppActive } from "../../lib/appState";
import { makePermissionStatusAtom } from "../../lib/permissionStatusAtom";
import { whenLaunchSettled } from "../../lib/launchSettled";
import {
  acquireAudioSession,
  activateAudioSession,
  releaseAudioSession,
} from "../../lib/audioSession";

// The native constructor expects platform-flattened options, as built by useAudioRecorder.
const { ios: IOS_RECORDING_OPTIONS, android: ANDROID_RECORDING_OPTIONS } =
  RecordingPresets.HIGH_QUALITY;
const VOICE_RECORDING_OPTIONS = {
  extension: RecordingPresets.HIGH_QUALITY.extension,
  sampleRate: RecordingPresets.HIGH_QUALITY.sampleRate,
  numberOfChannels: RecordingPresets.HIGH_QUALITY.numberOfChannels,
  bitRate: RecordingPresets.HIGH_QUALITY.bitRate,
  isMeteringEnabled: true,
  ...(Platform.OS === "ios" ? IOS_RECORDING_OPTIONS : ANDROID_RECORDING_OPTIONS),
};

// One firm buzz means "talk now", two short ones mean the microphone stopped. Android only:
// iOS silences haptics while its audio session records.
function cueListening(listening: boolean): void {
  if (Platform.OS !== "android") return;
  const cue = listening
    ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
    : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  void cue.catch(() => {});
}

function keepScreenAwake(tag: string): () => void {
  const activation = activateKeepAwakeAsync(tag);
  void activation.catch(() => {});
  // Release after activation settles, even if the recording ends immediately.
  return () => void activation.then(() => deactivateKeepAwake(tag)).catch(() => {});
}

export const deviceMicrophoneOrder = (saved?: ReadonlyArray<MicrophoneEntry>) =>
  microphoneOrder(saved, Platform.OS === "android" ? "android" : "ios");

function readDictationStyle(registry: AtomRegistry.AtomRegistry): DictationStyle {
  const current = registry.get(mobilePreferencesAtom);
  return resolveDictationStyle(
    AsyncResult.isSuccess(current) ? current.value.dictationStyle : undefined,
  );
}

export function useDictationStyle(): DictationStyle {
  const current = useAtomValue(mobilePreferencesAtom);
  return resolveDictationStyle(
    AsyncResult.isSuccess(current) ? current.value.dictationStyle : undefined,
  );
}

/**
 * "checking" until the first availability probe settles; re-probed on foreground. The Android
 * probe binds Google's speech service, so it waits until the launch splash is gone.
 */
export const localVoiceTranscriberAtom = makePermissionStatusAtom<
  VoiceTranscriber | null | "checking"
>({
  label: "mobile:voice-input:transcriber",
  initial: "checking",
  read: async () => {
    if (Platform.OS === "android") await whenLaunchSettled();
    return getLocalVoiceTranscriber().catch(() => null);
  },
}).pipe(Atom.keepAlive);

export const rawAudioChoiceAtom = Atom.make((get) => {
  const preferences = get(mobilePreferencesAtom);
  return AsyncResult.isSuccess(preferences) && preferences.value.dictationEnabled !== false
    ? preferences.value.rawAudioEnabled
    : false;
});

const dictationEnabledAtom = Atom.make((get) => {
  const preferences = get(mobilePreferencesAtom);
  if (!AsyncResult.isSuccess(preferences) || preferences.value.dictationEnabled === false)
    return false;
  const destination = get(voiceGrantAtom)?.destination;
  if (!destination) return true;
  if (destination.kind === "cloud") {
    const keysAtom = cloudVoiceKeysAtom(destination.environmentId);
    const keys = get(keysAtom);
    if (!AsyncResult.isSuccess(keys) || keys.value?.[destination.provider]) return true;
    if (!keys.waiting) get.addFinalizer(subscribeAppActive(() => get.refresh(keysAtom)));
    return false;
  }
  const statusAtom = voiceSpeechStatusAtom(destination.environmentId);
  const result = get(statusAtom);
  const status = AsyncResult.getOrElse(result, () => null);
  if (!status?.supported || status.state !== "missing-model") return status?.supported ?? true;
  if (!result.waiting) get.addFinalizer(subscribeAppActive(() => get.refresh(statusAtom)));
  return false;
});

export const voiceInputAvailableAtom = Atom.make((get) => {
  if (!get(dictationEnabledAtom)) return false;
  if (getNativeShowcaseScene() !== null) return true;
  const route = get(voiceRouteAtom);
  if (route) return route.transcriber !== null;
  const transcriber = get(localVoiceTranscriberAtom);
  return transcriber !== null && transcriber !== "checking";
});

/**
 * The app has one microphone and one dictation at a time, so the session
 * lives for the registry's lifetime rather than any screen's.
 */
export const voiceInputAtom = Atom.make((get) => {
  const registry = get.registry;
  // Mounted so the recorder can read known microphones synchronously.
  get.mount(mobilePreferencesAtom);
  const audioLevels = makeMutable<ReadonlyArray<number>>(
    Array<number>(VOICE_WAVEFORM_SAMPLE_COUNT).fill(0),
  );
  let keepAwakeSequence = 0;
  let audioToken: ReturnType<typeof acquireAudioSession> | null = null;
  let recordingMicrophoneOrder: ReadonlyArray<MicrophoneEntry> | null = null;
  const permission = createVoiceRecordingPermission(() => {
    void session.controller.appMovedToBackground();
  });
  const recorder = createLazyVoiceRecorder({
    setRecordingFocus,
    getDestination: () =>
      session.getSnapshot().rawAudio || registry.get(voiceRouteAtom) !== null
        ? "environment"
        : "local",
    create: (destination) =>
      destination === "local"
        ? createVoiceRecorder(VOICE_RECORDING_OPTIONS)
        : new AudioModule.AudioRecorder(VOICE_RECORDING_OPTIONS),
    onStatus: (status: RecordingStatus) => {
      session.controller.handleRecorderStatus({
        isFinished: status.isFinished,
        hasError: status.hasError || status.mediaServicesDidReset === true,
        error: status.error,
        url: status.url,
      });
    },
    selectInput: (inputs) => {
      const known = recordingMicrophoneOrder;
      if (!known) return null;
      const order = rememberMicrophones(known, inputs);
      if (order !== known) {
        void runAtomCommand(registry, saveMobilePreferences, {
          transform: (current) => ({
            microphones: rememberMicrophones(deviceMicrophoneOrder(current.microphones), inputs),
          }),
        });
      }
      return preferredMicrophoneInput(inputs, order);
    },
  });
  const getStyle = () => readDictationStyle(registry);
  const routeTranscriber = () => {
    const route = registry.get(voiceRouteAtom);
    if (route) return route.transcriber;
    const transcriber = registry.get(localVoiceTranscriberAtom);
    return transcriber === "checking" ? null : transcriber;
  };
  const session: VoiceInputSession = new VoiceInputSession({
    recorder,
    recordingDurationMillis: () => recorder.getStatus()?.durationMillis,
    canStart: (rawAudio) =>
      rawAudio ? registry.get(rawAudioChoiceAtom) === true : registry.get(voiceInputAvailableAtom),
    getTranscriber: () => {
      const transcriber = routeTranscriber();
      return transcriber && withDictationTidy(transcriber, getStyle);
    },
    postProcess: createDictationPostProcess({
      getStyle,
      handsFree: () => session.handsFree,
      cleanup: (transcript, draft, options, signal) => {
        const prepared = registry.get(dictationCleanupConnectionAtom);
        if (!prepared) return null;
        const context = getStyle().contextualCleanup
          ? session.readCleanupContext(draft.ownerKey, prepared.environmentId)
          : undefined;
        return runSpeech(
          postProcessEnvironmentTranscript(
            prepared,
            transcript,
            { text: draft.text, selection: draft.selection },
            context ? { ...options, context } : options,
            () => !context || getStyle().contextualCleanup,
          ),
          signal,
        ).then((result) => result.text);
      },
    }),
    onPostProcessingError: (error) => {
      console.warn("[voice-input] dictation cleanup failed; kept the quick-fixed text", error);
    },
    requestPermission: permission.requestPermission,
    configureRecording: async () => {
      const token = acquireAudioSession("recording");
      audioToken = token;
      try {
        const current = registry.get(mobilePreferencesAtom);
        const preferences = AsyncResult.isSuccess(current)
          ? current.value
          : await Effect.runPromise(
              AtomRegistry.getResult(registry, mobilePreferencesAtom).pipe(
                Effect.orElseSucceed(() => null),
              ),
            );
        recordingMicrophoneOrder = preferences
          ? deviceMicrophoneOrder(preferences.microphones)
          : null;
        const builtInMicFirst =
          Platform.OS === "ios" && recordingMicrophoneOrder?.[0]?.kind === "builtIn";
        // iOS doNotMix adds ~800 ms to AVAudioSession.setActive(true) even when idle.
        await activateAudioSession(token, {
          allowBluetoothRecording: !builtInMicFirst,
          mixWithOthers: Platform.OS === "ios",
        });
      } catch (error) {
        await releaseAudioSession(token).catch(() => {});
        throw error;
      }
    },
    releaseRecording: async () => {
      // A recorder that reached its duration limit skips stop().
      setRecordingFocus(false);
      if (audioToken) await releaseAudioSession(audioToken);
      audioToken = null;
    },
    deleteRecording: (uri) => new File(uri).delete(),
    sampleRecording: () => {
      const status = recorder.getStatus();
      return status?.isRecording
        ? { durationMillis: status.durationMillis, metering: status.metering }
        : null;
    },
    publishAudioLevels: (levels) => audioLevels.set(levels),
    keepAwake: () => keepScreenAwake(`voice-input:${++keepAwakeSequence}`),
    cueListening,
  });
  get.subscribe(voiceRouteAtom, () => {
    if (!session.getSnapshot().rawAudio) session.controller.cancel();
  });
  get.subscribe(rawAudioChoiceAtom, (enabled) => {
    const { rawAudio, state } = session.getSnapshot();
    if (!enabled && rawAudio && (state.phase === "preparing" || state.phase === "error")) {
      session.controller.cancel();
    }
  });
  get.subscribe(voiceInputAvailableAtom, (available) => {
    if (
      !available &&
      !session.getSnapshot().rawAudio &&
      session.controller.currentState.phase === "preparing"
    ) {
      session.controller.cancel();
    }
  });
  const stopLiveTranscript = subscribeLiveTranscript((text) => {
    if (session.controller.currentState.phase === "recording") setLiveDictationText(text);
  });
  const stopClearingLiveText = session.subscribe(() => {
    if (session.getSnapshot().state.phase === "preparing") setLiveDictationText("");
  });
  get.addFinalizer(() => {
    stopLiveTranscript();
    stopClearingLiveText();
    permission.dispose();
    session.dispose();
    recorder.release();
  });
  return { session, audioLevels };
}).pipe(Atom.keepAlive, Atom.withLabel("mobile:voice-input"));

/** Whether a finished recording is still being turned into text, for callers outside React. */
export function isTranscribingDictation(): boolean {
  const { phase } = appAtomRegistry.get(voiceInputAtom).session.getSnapshot().state;
  return phase === "transcribing" || phase === "post-processing";
}

export function useTranscribingDictation(): boolean {
  const { session } = useAtomValue(voiceInputAtom);
  return useSyncExternalStore(session.subscribe, isTranscribingDictation);
}

// A dictation is cancelled when its transcription route changes, and right after a launch the
// route still changes: the saved choice loads, then its environment connects.
const voiceRouteSettledAtom = Atom.make((get) => {
  if (!get(voiceGrantLoadedAtom)) return false;
  const route = get(voiceRouteAtom);
  return route ? route.transcriber !== null : get(localVoiceTranscriberAtom) !== "checking";
});

/**
 * Resolves once a dictation can start and stay started, or after `timeoutMs`, so a route that
 * never settles (its environment is offline) cannot hold a start forever.
 */
export function dictationRouteSettled(timeoutMs: number): Promise<void> {
  if (appAtomRegistry.get(voiceRouteSettledAtom)) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      stop();
      resolve();
    };
    const stop = appAtomRegistry.subscribe(voiceRouteSettledAtom, (settled) => {
      if (settled) finish();
    });
    const timer = setTimeout(finish, timeoutMs);
  });
}

/**
 * Hands-free dictation into a draft: it ends itself after a pause in speech. Reports whether the
 * words reached the draft, or the dictation ended any other way (nothing said, cancelled,
 * interrupted, refused).
 */
export function dictateHandsFree(
  draftKey: string,
  label: string,
  events: { readonly onCommitted: () => void; readonly onEnded: () => void },
): void {
  const { session } = appAtomRegistry.get(voiceInputAtom);
  const end = getComposerDraftSnapshot(draftKey).text.length;
  let started = false;
  let committed = false;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    unsubscribe();
    if (committed) events.onCommitted();
    else events.onEnded();
  };
  const unsubscribe = session.subscribe(() => {
    const { ownerKey, state } = session.getSnapshot();
    if (ownerKey !== draftKey || state.phase === "idle" || state.phase === "error") {
      if (started) finish();
      return;
    }
    started = true;
  });
  session
    .start({
      ...createVoiceInputTarget(
        draftKey,
        () => getComposerDraftSnapshot(draftKey).text,
        (text) => {
          setComposerDraftText(draftKey, text);
          committed = true;
        },
        { start: end, end },
      ),
      label,
      onNoSpeech: () => {},
    })
    .then(() => {
      if (!started) finish();
    }, finish);
}

/** Ends a hands-free dictation into `draftKey`, if it is still running. */
export function cancelDictation(draftKey: string): void {
  appAtomRegistry.get(voiceInputAtom).session.cancel(draftKey);
}

export function useGlobalVoiceInput() {
  const { session, audioLevels } = useAtomValue(voiceInputAtom);
  const isTranscriberAvailable = useAtomValue(voiceInputAvailableAtom);
  const disconnectedDestination = useAtomValue(disconnectedVoiceDestinationAtom);
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const m = useMessages();
  return {
    ...snapshot,
    state: resolveVoiceInputState(snapshot.state, m),
    ownerFocused: snapshot.ownerKey !== null && snapshot.focusedOwners.has(snapshot.ownerKey),
    isAvailable: isTranscriberAvailable,
    disconnectedDestination,
    canRetry: !snapshot.rawAudio && isTranscriberAvailable,
    audioLevels,
    isBusy: voiceInputBlocksSubmission(snapshot.state),
    session,
    // While the AI cleanup runs, the checkmark skips it and keeps the quick-fixed text.
    stop: () =>
      session.controller.currentState.phase === "post-processing"
        ? Promise.resolve(session.controller.skipPostProcessing())
        : session.controller.stop(),
    cancel: useCallback(() => {
      if (snapshot.state.phase === "error" && session.getSnapshot().state !== snapshot.state)
        return;
      session.cancel(snapshot.ownerKey);
    }, [session, snapshot.ownerKey, snapshot.state]),
  };
}
