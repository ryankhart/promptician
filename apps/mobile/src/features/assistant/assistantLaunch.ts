import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";

import type { AssistantModule } from "./assistantModule";

const NEW_THREAD_HREF = "/new";
/** How long a gesture waits for an environment to connect before it opens the new-thread screen. */
export const SCRATCH_ENVIRONMENT_WAIT_MS = 8_000;

export interface AssistantLaunchEnvironment {
  readonly assistant: Pick<AssistantModule, "takeLaunch" | "isLaunchCurrent" | "addListener">;
  readonly whenNavigationReady: (run: () => void) => void;
  readonly linkTo: (href: string) => void;
  /**
   * A finished recording is still becoming text. A recording itself never blocks a gesture:
   * Android pauses the app to deliver one, and the voice session ends a recording on pause.
   */
  readonly isTranscribing: () => boolean;
  /**
   * The connected environment a thread without a project starts on. With `settled`, null until
   * every connection has settled, because the most recently used one may still be connecting.
   */
  readonly scratchEnvironmentId: (when: "settled" | "now") => EnvironmentId | null;
  readonly onScratchEnvironmentChange: (listener: () => void) => () => void;
  /** Tells the user the gesture is waiting for a connection; returns the dismiss. */
  readonly showConnecting: () => () => void;
  /** Calls `open` with the No project folder's project, or reports the failure itself. */
  readonly startNoProjectThread: (
    environmentId: EnvironmentId,
    open: (project: EnvironmentProject) => void,
  ) => Promise<void>;
  /** Persists a real thread in the No project folder before live voice starts; null on failure. */
  readonly createThread: (project: EnvironmentProject) => Promise<ThreadId | null>;
  /** Cleans up an empty thread if the user left the app while it was being created. */
  readonly deleteUnusedThread: (environmentId: EnvironmentId, threadId: ThreadId) => void;
  /** Arms Focus live voice for the persisted thread before navigating to it. */
  readonly startLiveVoice: (environmentId: EnvironmentId, threadId: ThreadId) => void;
}

function threadHref(environmentId: EnvironmentId, threadId: ThreadId): string {
  return `/threads/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`;
}

/**
 * Opens a fresh persisted No project thread in Focus live voice on Android's assistant gesture,
 * or falls back to `/new`. Stops after any wait if the user left the app or dictation is transcribing.
 */
export function createAssistantLauncher(
  environment: Omit<AssistantLaunchEnvironment, "whenNavigationReady">,
): () => Promise<void> {
  let launching = false;
  const wanted = () => environment.assistant.isLaunchCurrent() && !environment.isTranscribing();

  // A gesture that starts the app arrives before its environments have connected.
  const scratchEnvironment = () =>
    new Promise<EnvironmentId | null>((resolve) => {
      const ready = environment.scratchEnvironmentId("settled");
      if (ready !== null) {
        resolve(ready);
        return;
      }
      const dismiss = environment.showConnecting();
      const finish = () => {
        clearTimeout(timer);
        unsubscribe();
        dismiss();
        // After the wait, one that is connected beats waiting on another that is still trying.
        resolve(environment.scratchEnvironmentId("now"));
      };
      const unsubscribe = environment.onScratchEnvironmentChange(() => {
        if (environment.scratchEnvironmentId("settled") !== null) finish();
      });
      const timer = setTimeout(finish, SCRATCH_ENVIRONMENT_WAIT_MS);
    });

  const openLiveVoiceThread = async (project: EnvironmentProject) => {
    if (!wanted()) return;
    const threadId = await environment.createThread(project);
    if (threadId === null) return;
    if (!wanted()) {
      environment.deleteUnusedThread(project.environmentId, threadId);
      return;
    }
    environment.startLiveVoice(project.environmentId, threadId);
    environment.linkTo(threadHref(project.environmentId, threadId));
  };

  const launch = async () => {
    const environmentId = await scratchEnvironment();
    if (!wanted()) return;
    if (environmentId === null) {
      environment.linkTo(NEW_THREAD_HREF);
      return;
    }
    let opened: Promise<void> | undefined;
    await environment.startNoProjectThread(environmentId, (project) => {
      opened = openLiveVoiceThread(project);
    });
    await opened;
  };

  return async () => {
    if (launching || !wanted()) return;
    launching = true;
    try {
      await launch();
    } finally {
      launching = false;
    }
  };
}

/** Runs the launcher for each assistant gesture, including the one that started the app. */
export function installAssistantLaunch(environment: AssistantLaunchEnvironment | null): () => void {
  if (!environment) return () => undefined;
  const launch = createAssistantLauncher(environment);
  const takeLaunch = () => {
    if (environment.assistant.takeLaunch()) void launch();
  };
  const subscription = environment.assistant.addListener("onAssist", takeLaunch);
  // The gesture that started the app arrives before this listener; the native side holds it.
  environment.whenNavigationReady(takeLaunch);
  return () => subscription.remove();
}
