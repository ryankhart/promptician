import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Atom from "effect/reactivity/Atom";
import { getMessages, msg } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { whenRootNavigationReady } from "../../lib/rootNavigation";
import { appAtomRegistry } from "../../state/atom-registry";
import { startOpeningEnvironmentThread } from "../../state/threads";
import {
  createPersistedLiveVoiceThread,
  deleteUnusedLiveVoiceThread,
} from "../live-voice/createLiveVoiceThread";
import { armPendingLiveVoiceStart } from "../live-voice/liveVoiceLaunch";
import {
  scratchDraftEnvironmentIdAtom,
  shellsSettledAtom,
} from "../prompt-links/newTaskPromptLink";
import { stopReadAloud } from "../read-aloud/readAloudPlayer";
import { talkMode } from "../talk-mode/talkModeRuntime";
import { startNoProjectThread } from "../threads/startNoProjectThread";
import { showThreadActionNotice } from "../threads/thread-action-notice";
import { isTranscribingDictation } from "../voice-input/VoiceInputProvider";
import type { AssistantLaunchEnvironment } from "./assistantLaunch";
import { assistantModule } from "./assistantModule";

// Null until connections settle: the most recently used environment may still be connecting.
const settledScratchEnvironmentIdAtom = Atom.make((get) =>
  get(shellsSettledAtom) ? get(scratchDraftEnvironmentIdAtom) : null,
).pipe(Atom.withLabel("mobile:assistant:scratch-environment"));

async function createAssistantThread(project: EnvironmentProject): Promise<ThreadId | null> {
  const created = await createPersistedLiveVoiceThread({
    environmentId: project.environmentId,
    project,
  });
  if (created.ok) return created.threadId;
  if (!created.interrupted) {
    const m = await getMessages();
    Dialog.alert(m(msg("Could not start live voice")), created.message);
  }
  return null;
}

/** The app's wiring for `installAssistantLaunch`; null where there is no assistant slot (iOS). */
export function assistantLaunchEnvironment(
  linkTo: (href: string) => void,
): AssistantLaunchEnvironment | null {
  if (!assistantModule) return null;
  return {
    assistant: assistantModule,
    whenNavigationReady: whenRootNavigationReady,
    linkTo,
    isTranscribing: isTranscribingDictation,
    scratchEnvironmentId: (when) =>
      appAtomRegistry.get(
        when === "settled" ? settledScratchEnvironmentIdAtom : scratchDraftEnvironmentIdAtom,
      ),
    onScratchEnvironmentChange: (listener) =>
      appAtomRegistry.subscribe(settledScratchEnvironmentIdAtom, listener),
    showConnecting: () => {
      let dismissed = false;
      let dismissNotice: (() => void) | undefined;
      void getMessages().then((m) => {
        if (dismissed) return;
        dismissNotice = showThreadActionNotice({
          phase: "running",
          label: m(msg("Connecting to start live voice")),
          description: null,
        });
      });
      return () => {
        dismissed = true;
        dismissNotice?.();
      };
    },
    startNoProjectThread,
    createThread: createAssistantThread,
    deleteUnusedThread: deleteUnusedLiveVoiceThread,
    startLiveVoice: (environmentId, threadId) => {
      talkMode.stop();
      stopReadAloud();
      armPendingLiveVoiceStart({
        environmentId,
        threadId,
        view: "focus",
        source: "assistant",
      });
      startOpeningEnvironmentThread(environmentId, threadId);
    },
  };
}
