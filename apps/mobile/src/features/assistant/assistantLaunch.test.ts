import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  createAssistantLauncher,
  installAssistantLaunch,
  SCRATCH_ENVIRONMENT_WAIT_MS,
} from "./assistantLaunch";

vi.mock("expo", () => ({ requireOptionalNativeModule: vi.fn(() => null) }));

const ENVIRONMENT_ID = EnvironmentId.make("env-pc");
const THREAD_ID = ThreadId.make("thread-live-1");
const PROJECT = {
  environmentId: ENVIRONMENT_ID,
  id: ProjectId.make("scratch"),
  title: "No project",
} as EnvironmentProject;

type LauncherEnvironment = Parameters<typeof createAssistantLauncher>[0];

function setup(overrides: Partial<LauncherEnvironment> = {}) {
  const events: string[] = [];
  let resolveThread: (threadId: ThreadId | null) => void = () => undefined;
  let autoCreate = true;
  const pendingThread = new Promise<ThreadId | null>((resolve) => {
    resolveThread = resolve;
  });
  // What the phone knows: a gesture waiting to be taken, whether the user is still in the app,
  // and the environment that has connected.
  const phone = {
    gesturePending: false,
    inApp: true,
    transcribing: false,
    environmentId: null as EnvironmentId | null,
    // Another environment is still connecting, so connections have not settled.
    othersConnecting: false,
  };
  let onAssist: () => void = () => undefined;
  let onEnvironment: () => void = () => undefined;
  const remove = vi.fn();
  const environment: LauncherEnvironment = {
    assistant: {
      takeLaunch: () => {
        const taken = phone.gesturePending;
        phone.gesturePending = false;
        return taken;
      },
      isLaunchCurrent: () => phone.inApp,
      addListener: (_event, listener) => {
        onAssist = listener;
        return { remove };
      },
    },
    linkTo: (href) => events.push(`link ${href}`),
    isTranscribing: () => phone.transcribing,
    scratchEnvironmentId: (when) =>
      when === "settled" && phone.othersConnecting ? null : phone.environmentId,
    onScratchEnvironmentChange: (listener) => {
      onEnvironment = listener;
      return () => events.push("stop watching connections");
    },
    showConnecting: () => {
      events.push("show connecting");
      return () => events.push("hide connecting");
    },
    startNoProjectThread: async (environmentId, open) => {
      events.push(`start ${environmentId}`);
      open(PROJECT);
    },
    createThread: async (project) => {
      events.push(`create thread ${project.id}`);
      return autoCreate ? THREAD_ID : pendingThread;
    },
    deleteUnusedThread: (environmentId, threadId) =>
      events.push(`delete unused ${environmentId}:${threadId}`),
    startLiveVoice: (environmentId, threadId) =>
      events.push(`live-voice focus ${environmentId}:${threadId}`),
    ...overrides,
  };
  return {
    events,
    phone,
    deferThreadCreation: () => {
      autoCreate = false;
    },
    finishThreadCreation: (threadId: ThreadId | null = THREAD_ID) => resolveThread(threadId),
    environment,
    remove,
    launch: createAssistantLauncher(environment),
    connect: () => {
      phone.environmentId = ENVIRONMENT_ID;
      onEnvironment();
    },
    gesture: () => {
      phone.gesturePending = true;
      onAssist();
    },
  };
}

const WAITED = ["show connecting", "stop watching connections", "hide connecting"];
const OPENED = [
  "start env-pc",
  "create thread scratch",
  "live-voice focus env-pc:thread-live-1",
  "link /threads/env-pc/thread-live-1",
];

describe("createAssistantLauncher", () => {
  it("creates a persisted No project thread and opens Focus live voice", async () => {
    const launcher = setup();
    launcher.phone.environmentId = ENVIRONMENT_ID;
    await launcher.launch();
    expect(launcher.events).toEqual(OPENED);
  });

  it("waits for the environment to connect when the gesture started the app", async () => {
    const launcher = setup();
    const launched = launcher.launch();
    expect(launcher.events).toEqual(["show connecting"]);
    launcher.connect();
    await launched;
    expect(launcher.events).toEqual([...WAITED, ...OPENED]);
  });

  it.each([
    {
      name: "opens the new-thread screen when no environment connects in time",
      connected: false,
      expected: [...WAITED, "link /new"],
    },
    {
      name: "uses the connected environment when another is still connecting after the wait",
      connected: true,
      expected: [...WAITED, ...OPENED],
    },
  ])("$name", async ({ connected, expected }) => {
    vi.useFakeTimers();
    try {
      const launcher = setup();
      launcher.phone.othersConnecting = true;
      if (connected) launcher.phone.environmentId = ENVIRONMENT_ID;
      const launched = launcher.launch();
      await vi.advanceTimersByTimeAsync(SCRATCH_ENVIRONMENT_WAIT_MS);
      await launched;
      expect(launcher.events).toEqual(expected);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    {
      name: "leaves a transcript that is on its way alone",
      overrides: { isTranscribing: () => true },
      expected: [],
    },
    {
      name: "opens nothing when persisted thread creation fails",
      overrides: { createThread: async () => null },
      expected: ["start env-pc"],
    },
  ])("$name", async ({ overrides, expected }) => {
    const launcher = setup(overrides);
    launcher.phone.environmentId = ENVIRONMENT_ID;
    await launcher.launch();
    expect(launcher.events).toEqual(expected);
  });

  it("never opens or starts live voice once the user left before an environment connects", async () => {
    const launcher = setup();
    const launched = launcher.launch();
    await Promise.resolve();
    launcher.phone.inApp = false;
    launcher.connect();
    await launched;
    expect(launcher.events).toEqual(WAITED);
  });

  it("deletes the unused thread and never starts live voice when the user leaves during creation", async () => {
    const launcher = setup();
    launcher.phone.environmentId = ENVIRONMENT_ID;
    launcher.deferThreadCreation();
    const launched = launcher.launch();
    await Promise.resolve();
    launcher.phone.inApp = false;
    launcher.finishThreadCreation(THREAD_ID);
    await launched;
    expect(launcher.events).toEqual([
      "start env-pc",
      "create thread scratch",
      "delete unused env-pc:thread-live-1",
    ]);
  });

  it.each([
    { name: "an environment connects", connected: false, expected: [...WAITED, ...OPENED] },
    { name: "thread creation finishes", connected: true, expected: OPENED },
  ])("starts one thread when the gesture repeats before $name", async ({ connected, expected }) => {
    const launcher = setup();
    if (connected) {
      launcher.phone.environmentId = ENVIRONMENT_ID;
      launcher.deferThreadCreation();
    }
    const first = launcher.launch();
    await Promise.resolve();
    const second = launcher.launch();
    if (connected) launcher.finishThreadCreation(THREAD_ID);
    else launcher.connect();
    await Promise.all([first, second]);
    expect(launcher.events).toEqual(expected);
  });
});

describe("installAssistantLaunch", () => {
  it("launches once per gesture, including the one that started the app", () => {
    // The launcher asks this first, synchronously, so each call is one launch.
    const isTranscribing = vi.fn(() => true);
    const launcher = setup({ isTranscribing });
    launcher.phone.gesturePending = true;
    const dispose = installAssistantLaunch({
      ...launcher.environment,
      whenNavigationReady: (run) => run(),
    });
    expect(isTranscribing).toHaveBeenCalledTimes(1);

    launcher.gesture();
    expect(isTranscribing).toHaveBeenCalledTimes(2);

    dispose();
    expect(launcher.remove).toHaveBeenCalledOnce();
    expect(installAssistantLaunch(null)()).toBeUndefined();
  });
});
