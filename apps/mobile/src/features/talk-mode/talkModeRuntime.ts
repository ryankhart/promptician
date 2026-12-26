import { useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { getMessages, msg } from "gt-react-native";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import * as Dialog from "../../components/ui/Dialog";
import { scopedThreadKey } from "../../lib/scopedEntities";
import type { ThreadFeedEntry } from "@t3tools/client-runtime/work-log/thread-feed";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { appAtomRegistry } from "../../state/atom-registry";
import { serverEnvironment } from "../../state/server";
import { selectThreadModel } from "../../state/thread-model-selection";
import { armTalkModeNote, type QueuedThreadMessage } from "../../state/thread-outbox";
import { environmentThreadDetails, environmentThreadShells } from "../../state/threads";
import { getComposerDraftSnapshot } from "../../state/use-composer-drafts";
import { stopReadAloud } from "../read-aloud/readAloudPlayer";
import {
  cancelDictation,
  dictateHandsFree,
  isTranscribingDictation,
} from "../voice-input/VoiceInputProvider";
import { TalkMode, type TalkModeState, type TalkSeat } from "./talkMode";
import { talkAnswer, type TalkAnswer } from "./talkAnswer";
import { effortOf, TALK_MODE_EFFORT, withEffort, withTalkModeEffort } from "./talkEffort";

let keepAwakeCount = 0;

/** Threads whose effort talk mode lowered, with the effort typed messages get back once it ends. */
const loweredEfforts = new Map<
  string,
  {
    readonly ref: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };
    readonly effort: string | undefined;
  }
>();

function talkModeSelection(message: QueuedThreadMessage): ModelSelection | undefined {
  const selection = message.modelSelection;
  if (selection === undefined) return undefined;
  const capabilities = appAtomRegistry
    .get(serverEnvironment.configValueAtom(message.environmentId))
    ?.providers.find((provider) => provider.instanceId === selection.instanceId)
    ?.models.find((model) => model.slug === selection.model)?.capabilities;
  const lowered = withTalkModeEffort(selection, capabilities);
  const key = scopedThreadKey(message.environmentId, message.threadId);
  if (lowered !== selection && !loweredEfforts.has(key)) {
    loweredEfforts.set(key, {
      ref: { environmentId: message.environmentId, threadId: message.threadId },
      effort: effortOf(selection),
    });
  }
  return lowered;
}

function restoreTalkModeEfforts(): void {
  if (loweredEfforts.size === 0) return;
  const entries = [...loweredEfforts.values()];
  loweredEfforts.clear();
  void getMessages().then((m) => {
    for (const { ref, effort } of entries) {
      const thread = appAtomRegistry.get(environmentThreadShells.threadShellAtom(ref));
      // An effort someone picked meanwhile stays.
      if (thread && effortOf(thread.modelSelection) === TALK_MODE_EFFORT) {
        selectThreadModel(ref, withEffort(thread.modelSelection, effort), m);
      }
    }
  });
}

export const talkMode = new TalkMode({
  listen: (draftKey, events) => dictateHandsFree(draftKey, "Talk mode", events),
  stopListening: cancelDictation,
  stopSpeaking: stopReadAloud,
  readDraft: (draftKey) => getComposerDraftSnapshot(draftKey).text,
  draftIsEmpty: (draftKey) => {
    const draft = getComposerDraftSnapshot(draftKey);
    return draft.text.trim().length === 0 && draft.attachments.length === 0;
  },
  armNote: (note) => armTalkModeNote(note && { ...note, selectModel: talkModeSelection }),
  cannotSpeak: () =>
    void getMessages().then((m) =>
      Dialog.alert(
        m(msg("Talk mode can't read replies here")),
        m(
          msg(
            "Read aloud works only over a direct Tailscale connection to your PC. What you said is in the message box.",
          ),
        ),
      ),
    ),
  // The conversation shouldn't stop because the screen timed out while the agent worked. Each run
  // gets its own tag so a late release from the last one can't drop this one's.
  keepAwake: () => {
    const tag = `talk-mode-${(keepAwakeCount += 1)}`;
    const activation = activateKeepAwakeAsync(tag);
    void activation.catch(() => {});
    return () => void activation.then(() => deactivateKeepAwake(tag)).catch(() => {});
  },
  restoreEffort: restoreTalkModeEfforts,
});

// Leaving the app ends the loop so nothing is sent, played, or recorded out of sight. A live
// recording is left to the recorder, which ends it itself but sits out the permission prompt.
AppState.addEventListener("change", (appState) => {
  if (appState !== "background" || talkMode.getState() === null) return;
  if (!talkMode.isRecording() || isTranscribingDictation()) talkMode.stop();
});

export function useTalkModeState(): TalkModeState | null {
  return useSyncExternalStore(talkMode.subscribe, talkMode.getState);
}

const NO_THREAD_ATOM = Atom.make(null).pipe(Atom.withLabel("mobile-talk-mode-thread:none"));

/** How the run for talk mode's sent message stands on this screen; null when nothing is sent. */
export function useTalkAnswer(
  target: ScopedThreadRef | null,
  feed: ReadonlyArray<ThreadFeedEntry>,
): TalkAnswer | null {
  const messageId = useTalkModeState()?.messageId ?? null;
  const thread = useAtomValue(
    messageId === null || target === null
      ? NO_THREAD_ATOM
      : environmentThreadDetails.quietThreadAtom(target),
  );
  return messageId === null ? null : talkAnswer(feed, thread?.projection.runs ?? null, messageId);
}

/** Reports the composer on screen to talk mode; `seat` is null while its screen isn't focused. */
export function useTalkModeSeat(seat: TalkSeat | null): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the latest send, answer and readiness to the talk mode loop outside React.
  useEffect(() => {
    if (seat) talkMode.updateSeat(seat);
  });
  const key = seat?.key ?? null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the talk mode loop its thread screen went away or lost focus.
  useEffect(() => {
    if (key === null) return;
    return () => talkMode.releaseSeat(key);
  }, [key]);
}
