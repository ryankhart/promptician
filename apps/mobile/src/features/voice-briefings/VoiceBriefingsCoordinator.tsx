// Custom build: voice briefings. The phone says when a thread finishes or needs you, and can take
// a spoken reply into that thread's message box. Settings > Voice > Voice briefings.
import { useAtomValue } from "@effect/atom-react";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import {
  CommandId,
  MessageId,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Option from "effect/Option";
import { getRecordingPermissionsAsync } from "expo-audio";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";

import { makeQueuedMessageMetadata } from "../../lib/commandMetadata";
import { scopedThreadKey } from "../../lib/scopedEntities";
import type { Preferences } from "../../persistence/mobile-preferences";
import { appAtomRegistry } from "../../state/atom-registry";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { threadListEnvironmentsAtom } from "../../state/presentation";
import { getQueuedRunEdit } from "../../state/queued-run-edit";
import { environmentSession, readEnvironmentScope } from "../../state/session";
import { enqueueThreadOutboxMessage } from "../../state/thread-outbox";
import { environmentThreadDetails, environmentThreadShells } from "../../state/threads";
import {
  clearComposerDraftContent,
  getComposerDraftSnapshot,
} from "../../state/use-composer-drafts";
import { getThreadDeepLinkOnScreen } from "../agent-awareness/notificationNavigation";
import { listMobileThreadsNeedingYou } from "../home/needsYouMenu";
import { readAloudController } from "../read-aloud/playback";
import { getReadAloudState, startReadAloud, stopReadAloud } from "../read-aloud/readAloudPlayer";
import { readAloudBaseUrl, resolveReadAloudServerUrl } from "../read-aloud/readAloudServer";
import { talkMode } from "../talk-mode/talkModeRuntime";
import { readAloudVoiceFrom } from "../talk-mode/talkSpeech";
import {
  cancelDictation,
  dictateHandsFree,
  dictationRouteSettled,
  isTranscribingDictation,
  voiceInputAtom,
} from "../voice-input/VoiceInputProvider";
import { VoiceBriefingQueue, type VoiceBriefingSettings } from "./voiceBriefingQueue";
import {
  nextBriefings,
  type Briefing,
  type BriefingCandidate,
  type BriefingMemory,
} from "./voiceBriefings";
import { voiceBriefingsModule } from "./voiceBriefingsModule";

const SERVICE_TITLE = "Voice briefings are on";
const SERVICE_TEXT =
  "Says when a thread finishes or needs you, even with the screen off. Stays quiet during calls, on silent and in Do not disturb.";

function log(message: string): void {
  // Logcat tag ReactNativeJS; no thread titles or words, so nothing private lands in the log.
  console.log(`[voice-briefings] ${message}`);
}

interface BriefingSettings extends VoiceBriefingSettings {
  readonly enabled: boolean;
}

export function voiceBriefingSettingsFrom(
  preferences: Pick<
    Preferences,
    "voiceBriefingsEnabled" | "voiceBriefingsListen" | "voiceBriefingsSend"
  > | null,
): BriefingSettings {
  return {
    enabled: preferences?.voiceBriefingsEnabled === true,
    listen: preferences?.voiceBriefingsListen !== false,
    send: preferences?.voiceBriefingsSend === true,
  };
}

function currentSettings(): BriefingSettings {
  const preferences = appAtomRegistry.get(mobilePreferencesAtom);
  return voiceBriefingSettingsFrom(AsyncResult.isSuccess(preferences) ? preferences.value : null);
}

function candidates(): BriefingCandidate[] {
  const { settlementEnvironmentIds, snoozeEnvironmentIds } = appAtomRegistry.get(
    threadListEnvironmentsAtom,
  );
  return listMobileThreadsNeedingYou({
    threads: appAtomRegistry.get(environmentThreadShells.navigationThreadShellsAtom),
    now: new Date().toISOString(),
    settlementEnvironmentIds,
    snoozeEnvironmentIds,
  }).map(({ thread, kind, sinceMs }) => ({
    key: scopedThreadKey(thread.environmentId, thread.id),
    environmentId: thread.environmentId,
    threadId: thread.id,
    title: thread.title,
    kind,
    sinceMs,
  }));
}

function threadRef(briefing: Briefing) {
  return {
    environmentId: briefing.environmentId as EnvironmentId,
    threadId: briefing.threadId as ThreadId,
  };
}

function readAloudServerUrl(environmentId: EnvironmentId): string | null {
  const prepared = appAtomRegistry.get(
    environmentSession.preparedConnectionValueAtom(environmentId),
  );
  return resolveReadAloudServerUrl(
    Option.isSome(prepared)
      ? readAloudBaseUrl(prepared.value.target._tag, prepared.value.httpBaseUrl)
      : null,
  );
}

let spoken = 0;
const BRIEFING_MESSAGE_PREFIX = "voice-briefing:";

/** Stops a briefing being spoken, leaving any other reading alone. */
function stopBriefingSpeech(): void {
  if (getReadAloudState().messageId?.startsWith(BRIEFING_MESSAGE_PREFIX)) stopReadAloud();
}

/** Why it must not speak right now, or null. */
function hushReason(briefing: Briefing, kind: "briefing" | "acknowledgement"): string | null {
  const blocker = voiceBriefingsModule?.speechBlocker() ?? null;
  if (blocker !== null) return blocker;
  // The reply's "Sent." is said to the person looking at the thread; a briefing isn't.
  if (kind === "briefing" && onScreen(briefing)) return "on screen";
  // Off screen it speaks only while the "Voice briefings are on" notification shows, so it can
  // always be turned off from there.
  if (AppState.currentState !== "active" && voiceBriefingsModule?.isServiceRunning() !== true) {
    return "no background notification";
  }
  return null;
}

function speak(
  briefing: Briefing,
  text: string,
  kind: "briefing" | "acknowledgement",
): Promise<boolean> {
  const serverUrl = readAloudServerUrl(briefing.environmentId as EnvironmentId);
  if (serverUrl === null) {
    log("can't speak: no direct Tailscale connection to the PC's voice");
    return Promise.resolve(false);
  }
  const hushed = hushReason(briefing, kind);
  if (hushed !== null) {
    log(`stayed quiet: ${hushed}`);
    return Promise.resolve(false);
  }
  const messageId = `${BRIEFING_MESSAGE_PREFIX}${(spoken += 1)}`;
  return new Promise((resolve) => {
    // Another app taking the audio for good pauses the player without an end event; give up
    // well after a briefing (at most about 300 characters) would have finished.
    const timer = setTimeout(
      () => {
        clearInterval(watch);
        if (getReadAloudState().messageId === messageId) stopReadAloud();
        resolve(false);
      },
      20_000 + text.length * 100,
    );
    // Do not disturb, a call or opening the thread can start while the speech loads or plays.
    const watch = setInterval(() => {
      const reason = hushReason(briefing, kind);
      if (reason === null || getReadAloudState().messageId !== messageId) return;
      log(`stopped speaking: ${reason}`);
      stopReadAloud();
    }, 500);
    void startReadAloud({
      messageId,
      markdown: text,
      serverUrl,
      voice: readAloudVoiceFrom(appAtomRegistry.get(mobilePreferencesAtom)),
      quiet: true,
      backgroundPlayback: true,
      onEnd: (outcome) => {
        clearTimeout(timer);
        clearInterval(watch);
        log(`spoke: ${outcome}`);
        resolve(outcome === "finished");
      },
    });
  });
}

/** The question on a thread's question card, read from the thread once it loads. */
function question(briefing: Briefing): Promise<string | null> {
  const atom = environmentThreadDetails.pendingRequestsAtom(threadRef(briefing));
  return new Promise((resolve) => {
    let done = false;
    let unsubscribe: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (value: string | null) => {
      if (done) return;
      done = true;
      if (timer !== null) clearTimeout(timer);
      unsubscribe?.();
      resolve(value);
    };
    const read = () => {
      const requests = appAtomRegistry.get(atom);
      if (requests !== null) finish(requests.userInputs[0]?.questions[0]?.question ?? null);
    };
    // Subscribing loads the thread, as opening it would.
    unsubscribe = appAtomRegistry.subscribe(atom, read);
    if (done) unsubscribe();
    else timer = setTimeout(() => finish(null), 4_000);
    read();
  });
}

function microphoneBusy(): boolean {
  const { state } = appAtomRegistry.get(voiceInputAtom).session.getSnapshot();
  return state.phase !== "idle" && state.phase !== "error";
}

async function canListen(briefing: Briefing): Promise<boolean> {
  // Android stops the phone's speech recognition once the app leaves the screen.
  if (AppState.currentState !== "active") return false;
  if (talkMode.getState() !== null || microphoneBusy()) return false;
  // A queued message open for editing owns the message box.
  if (getQueuedRunEdit(briefing.key) !== null) return false;
  const permission = await getRecordingPermissionsAsync().catch(() => null);
  return permission?.granted === true;
}

/** The draft a briefing is dictating into, so turning briefings off can stop it. */
let listeningKey: string | null = null;

function listen(briefing: Briefing): Promise<{ before: string; after: string } | null> {
  const draftKey = briefing.key;
  // Set before the wait, so turning briefings off during it keeps the microphone closed.
  listeningKey = draftKey;
  return dictationRouteSettled(3_000).then(
    () =>
      new Promise((resolve) => {
        // The wait can outlast what canListen saw: look again right before the microphone opens.
        if (
          listeningKey !== draftKey ||
          !currentSettings().listen ||
          AppState.currentState !== "active" ||
          talkMode.getState() !== null ||
          microphoneBusy() ||
          getQueuedRunEdit(draftKey) !== null
        ) {
          if (listeningKey === draftKey) listeningKey = null;
          resolve(null);
          return;
        }
        // Taken now, so text typed during the wait counts as already there, not as the reply.
        const before = getComposerDraftSnapshot(draftKey).text;
        const finish = (value: { before: string; after: string } | null) => {
          if (listeningKey === draftKey) listeningKey = null;
          resolve(value);
        };
        dictateHandsFree(draftKey, "Voice briefing", {
          onCommitted: () => finish({ before, after: getComposerDraftSnapshot(draftKey).text }),
          onEnded: () => finish(null),
        });
      }),
  );
}

async function send(briefing: Briefing, text: string): Promise<boolean> {
  const thread = appAtomRegistry.get(environmentThreadShells.threadShellAtom(threadRef(briefing)));
  const draft = getComposerDraftSnapshot(briefing.key);
  // Only words: a photo, pasted context or an armed /clear waits for a look before it goes.
  if (
    !thread ||
    // Sending is said to the person at the phone; off screen it stays a draft.
    AppState.currentState !== "active" ||
    // As the message box's Send: a connection that can only read threads can't send to them.
    !readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope) ||
    draft.text.trim() !== text ||
    draft.attachments.length > 0 ||
    draft.context !== undefined ||
    draft.freshContext === true
  ) {
    return false;
  }
  const metadata = makeQueuedMessageMetadata();
  try {
    await enqueueThreadOutboxMessage({
      environmentId: thread.environmentId,
      threadId: thread.id,
      messageId: MessageId.make(metadata.messageId),
      commandId: CommandId.make(metadata.commandId),
      text,
      attachments: [],
      // As the message box's own Send picks them.
      modelSelection: draft.modelSelection ?? thread.modelSelection,
      runtimeMode: draft.runtimeMode ?? thread.runtimeMode,
      interactionMode: draft.interactionMode ?? thread.interactionMode,
      // Queues behind a run that started meanwhile instead of steering it.
      dispatchMode: "queue",
      createdAt: metadata.createdAt,
    });
  } catch (error) {
    log(`couldn't send: ${String(error)}`);
    return false;
  }
  if (getComposerDraftSnapshot(briefing.key).text.trim() === text) {
    clearComposerDraftContent(briefing.key);
  }
  return true;
}

function onScreen(briefing: Briefing): boolean {
  return (
    AppState.currentState === "active" &&
    getThreadDeepLinkOnScreen() ===
      `/threads/${encodeURIComponent(briefing.environmentId)}/${encodeURIComponent(briefing.threadId)}`
  );
}

const queue = new VoiceBriefingQueue({
  settings: currentSettings,
  blocker: () => voiceBriefingsModule?.speechBlocker() ?? null,
  busy: () =>
    talkMode.getState() !== null ||
    isTranscribingDictation() ||
    microphoneBusy() ||
    getReadAloudState().status !== "idle" ||
    ["loading", "playing"].includes(readAloudController.getSnapshot().status),
  isOnScreen: onScreen,
  stillWaiting: (briefing) =>
    candidates().some(
      (candidate) =>
        candidate.key === briefing.key &&
        candidate.kind === briefing.kind &&
        candidate.sinceMs === briefing.sinceMs,
    ),
  question,
  speak,
  canListen,
  listen,
  send,
  log,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

/** Watches the Needs you list while briefings are on; returns the stop. */
function watchThreads(): () => void {
  let memory: BriefingMemory | null = null;
  const look = () => {
    const loaded = appAtomRegistry
      .get(environmentThreadShells.navigationThreadShellsAtom)
      .map((thread) => thread.environmentId);
    const next = nextBriefings(memory, candidates(), loaded, Date.now());
    memory = next.memory;
    if (next.briefings.length > 0) log(`new: ${next.briefings.map((b) => b.kind).join(", ")}`);
    queue.add(next.briefings);
  };
  const unsubscribeShells = appAtomRegistry.subscribe(
    environmentThreadShells.navigationThreadShellsAtom,
    look,
  );
  const unsubscribeEnvironments = appAtomRegistry.subscribe(threadListEnvironmentsAtom, look);
  look();
  return () => {
    unsubscribeShells();
    unsubscribeEnvironments();
    queue.clear();
    stopBriefingSpeech();
    const key = listeningKey;
    listeningKey = null;
    if (key !== null) cancelDictation(key);
  };
}

/**
 * Keeps the app running while it's off screen; Android allows starting this only on screen.
 * Asked again on every return to the screen even when the service already runs: after the app
 * reloads itself (an update), the new JavaScript needs its own keep-alive task.
 */
function keepRunningInBackground(): void {
  const native = voiceBriefingsModule;
  if (!native || AppState.currentState !== "active") return;
  // Without notification permission (Android 13+) the Turn off notification wouldn't show, so
  // briefings then speak only while the app is on screen.
  void Notifications.getPermissionsAsync()
    .then((permission) => permission.granted)
    .catch(() => false)
    .then((granted) => {
      if (!granted) {
        log("on screen only: notifications aren't allowed");
        return;
      }
      if (AppState.currentState !== "active") return;
      if (!native.startService(SERVICE_TITLE, SERVICE_TEXT)) log("background service refused");
    });
}

/** Mounted once for the app's lifetime; renders nothing. */
export function VoiceBriefingsCoordinator() {
  const preferences = useAtomValue(mobilePreferencesAtom);
  const enabled =
    Platform.OS === "android" &&
    voiceBriefingsModule !== null &&
    AsyncResult.isSuccess(preferences) &&
    voiceBriefingSettingsFrom(preferences.value).enabled;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts and stops the thread watcher and the Android background service with the setting
  useEffect(() => {
    const native = voiceBriefingsModule;
    if (!enabled || !native) {
      native?.stopService();
      return;
    }
    log("on");
    let stopWatching: (() => void) | null = watchThreads();
    const stopWatchingOnce = () => {
      stopWatching?.();
      stopWatching = null;
    };
    keepRunningInBackground();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") keepRunningInBackground();
    });
    const turnOff = native.addListener("onTurnOff", () => {
      log("turned off from the notification");
      // Right away: once the service stops, timers may pause before the saved setting lands.
      stopWatchingOnce();
      appState.remove();
      void runAtomCommand(appAtomRegistry, saveMobilePreferences, {
        voiceBriefingsEnabled: false,
      });
    });
    return () => {
      log("off");
      stopWatchingOnce();
      appState.remove();
      turnOff.remove();
      native.stopService();
    };
  }, [enabled]);

  return null;
}
