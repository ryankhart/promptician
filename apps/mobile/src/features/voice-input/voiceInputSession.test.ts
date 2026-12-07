import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { PreparedVoiceTranscription } from "@t3tools/client-runtime/voice-input";
import { resetVoiceInputGlobalsForTests } from "../../../../../packages/client-runtime/src/voice-input/controller";
import {
  acquireAudioSession,
  activateAudioSession,
  isAudioSessionOwner,
  releaseAudioSession,
} from "../../lib/audioSession";

const audio = vi.hoisted(() => ({
  setMode: vi.fn(async (_mode: unknown) => {}),
  setActive: vi.fn(async (_active: boolean) => {}),
}));
vi.mock("expo-audio", () => ({
  AudioModule: {},
  setAudioModeAsync: audio.setMode,
  setIsAudioActiveAsync: audio.setActive,
}));

import {
  createVoiceInputTarget,
  VoiceInputSession,
  type VoiceInputSessionDependencies,
  type VoiceRecordingSample,
} from "./voiceInputSession";

function createSession(
  overrides?: Partial<
    Pick<
      VoiceInputSessionDependencies,
      "configureRecording" | "releaseRecording" | "sampleRecording" | "cueListening"
    >
  >,
) {
  const releaseKeepAwake = vi.fn();
  const keepAwake = vi.fn(() => releaseKeepAwake);
  const publishAudioLevels = vi.fn();
  const recorder = {
    uri: "file:///voice.m4a",
    prepareToRecordAsync: vi.fn(async () => {}),
    record: vi.fn(),
    stop: vi.fn(async () => {}),
  };
  const prepare = vi.fn(async (): Promise<PreparedVoiceTranscription> => ({
    locale: "en-US",
    transcribe: async () => "spoken text",
  }));
  const session = new VoiceInputSession({
    recorder,
    getTranscriber: () => ({ prepare }),
    requestPermission: async () => ({ granted: true, canAskAgain: true }),
    configureRecording: async () => {},
    releaseRecording: vi.fn(async () => {}),
    deleteRecording: vi.fn(),
    sampleRecording: () => null,
    publishAudioLevels,
    keepAwake,
    ...overrides,
  });
  return { session, recorder, prepare, keepAwake, releaseKeepAwake, publishAudioLevels };
}

describe("global voice input", () => {
  beforeEach(() => resetVoiceInputGlobalsForTests());

  it.each(["retry", "takeover"])(
    "handles failed deactivation with %s without notifying a released owner",
    async (action) => {
      const pause = vi.fn();
      const playback = acquireAudioSession("recording", pause);
      await activateAudioSession(playback);
      audio.setActive.mockRejectedValueOnce(new Error("Deactivation failed"));
      await expect(releaseAudioSession(playback)).rejects.toThrow("Deactivation failed");
      if (action === "retry") {
        await releaseAudioSession(playback);
        expect(audio.setActive).toHaveBeenLastCalledWith(false);
      }
      const recording = acquireAudioSession("recording");
      expect(pause).not.toHaveBeenCalled();
      await releaseAudioSession(recording);
      vi.clearAllMocks();
    },
  );

  it.each(["complete", "activation failure"])(
    "protects recording from inline playback and releases its session after %s",
    async (outcome) => {
      const pause = vi.fn();
      const playback = acquireAudioSession("playback", pause);
      await activateAudioSession(playback);
      let recording!: ReturnType<typeof acquireAudioSession>;
      const { session, recorder } = createSession({
        configureRecording: async () => {
          recording = acquireAudioSession("recording");
          try {
            await activateAudioSession(recording, { allowBluetoothRecording: false });
          } catch (error) {
            await releaseAudioSession(recording);
            throw error;
          }
        },
        releaseRecording: () => releaseAudioSession(recording),
      });
      if (outcome === "activation failure") {
        audio.setActive.mockRejectedValueOnce(new Error("Audio activation failed"));
      }
      await session.start(createVoiceInputTarget("first", () => "", vi.fn(), { start: 0, end: 0 }));
      expect(audio.setMode).toHaveBeenCalledWith(
        expect.objectContaining({ allowsRecording: true, allowBluetoothRecording: false }),
      );
      expect(pause).toHaveBeenCalledOnce();
      expect(isAudioSessionOwner(playback)).toBe(false);
      if (outcome === "complete") {
        expect(recorder.record).toHaveBeenCalledOnce();
        expect(session.controller.currentState.phase).toBe("recording");
        audio.setMode.mockClear();
        audio.setActive.mockClear();
        await releaseAudioSession(playback);
        const blockedPlayback = acquireAudioSession("playback");
        expect(await activateAudioSession(blockedPlayback)).toBe(false);
        await releaseAudioSession(blockedPlayback);
        expect(audio.setMode).not.toHaveBeenCalled();
        expect(audio.setActive).not.toHaveBeenCalled();
        expect(isAudioSessionOwner(recording)).toBe(true);
        await session.controller.stop();
      } else {
        expect(recorder.record).not.toHaveBeenCalled();
        expect(session.controller.currentState.phase).toBe("error");
      }
      expect(audio.setActive).toHaveBeenLastCalledWith(false);
      expect(isAudioSessionOwner(recording)).toBe(false);
      const replay = acquireAudioSession("playback");
      expect(await activateAudioSession(replay)).toBe(true);
      expect(audio.setMode).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ allowBluetoothRecording: false }),
      );
      expect(audio.setActive).toHaveBeenLastCalledWith(true);
      await releaseAudioSession(replay);
      vi.clearAllMocks();
    },
  );

  it.each([
    { selection: { start: 6, end: 11 }, expected: "hello spoken text", cursor: 17 },
    { selection: { start: 6, end: 6 }, expected: "hello spoken text world", cursor: 18 },
  ])(
    "keeps the starting selection $selection after navigation",
    async ({ selection, expected, cursor }) => {
      const { session } = createSession();
      const commit = vi.fn();
      await session.start(createVoiceInputTarget("first", () => "hello world", commit, selection));
      await session.start(
        createVoiceInputTarget("second", () => "other prompt", vi.fn(), { start: 12, end: 12 }),
      );
      await session.controller.stop();
      expect(commit).toHaveBeenCalledWith(expected, {
        start: cursor,
        end: cursor,
      });
    },
  );

  it("appends to the starting draft after its screen leaves and another draft opens", async () => {
    const { session, recorder } = createSession();
    const drafts = new Map([
      ["first", "original prompt"],
      ["second", "other prompt"],
    ]);
    let visibleDraft = "first";
    const targetKey = visibleDraft;
    await session.start(
      createVoiceInputTarget(
        targetKey,
        () => drafts.get(targetKey) ?? null,
        (text) => drafts.set(targetKey, text),
        { start: 15, end: 15 },
      ),
    );
    visibleDraft = "second";
    expect(session.controller.currentState.phase).toBe("recording");
    expect(recorder.stop).not.toHaveBeenCalled();
    await session.controller.stop();

    expect(drafts.get("first")).toBe("original prompt spoken text");
    expect(drafts.get(visibleDraft)).toBe("other prompt");
    expect(session.controller.currentState.phase).toBe("idle");
  });

  it.each(["preparing", "recording", "transcribing"] as const)(
    "keeps one recorder and its original target during %s",
    async (phase) => {
      const preparation = Promise.withResolvers<PreparedVoiceTranscription>();
      const preparationEntered = Promise.withResolvers<void>();
      const transcription = Promise.withResolvers<string>();
      const transcriptionEntered = Promise.withResolvers<void>();
      const { session, recorder, prepare } = createSession();
      prepare.mockImplementationOnce(() => {
        preparationEntered.resolve();
        return preparation.promise;
      });
      const firstCommit = vi.fn();
      const secondCommit = vi.fn();
      const starting = session.start(
        createVoiceInputTarget("first", () => "first", firstCommit, { start: 5, end: 5 }),
      );
      await preparationEntered.promise;
      let stopping: Promise<void> | null = null;
      if (phase !== "preparing") {
        preparation.resolve({
          locale: "en-US",
          transcribe: () => {
            transcriptionEntered.resolve();
            return transcription.promise;
          },
        });
        await starting;
      }
      if (phase === "transcribing") {
        stopping = session.controller.stop();
        await transcriptionEntered.promise;
      }
      await session.start(
        createVoiceInputTarget("second", () => "second", secondCommit, { start: 6, end: 6 }),
      );
      expect(session.ownerKey).toBe("first");
      expect(session.controller.currentState.phase).toBe(phase);
      expect(prepare).toHaveBeenCalledTimes(1);
      preparation.resolve({ locale: "en-US", transcribe: async () => "spoken text" });
      await starting;
      transcription.resolve("spoken text");
      await (stopping ?? session.controller.stop());
      expect(recorder.record).toHaveBeenCalledTimes(1);
      expect(firstCommit).toHaveBeenCalledWith("first spoken text", { start: 17, end: 17 });
      expect(secondCommit).not.toHaveBeenCalled();
    },
  );

  it.each(["changed", "removed"] as const)(
    "does not overwrite a %s starting draft",
    async (change) => {
      const { session } = createSession();
      let text: string | null = "first";
      const commit = vi.fn();
      await session.start(
        createVoiceInputTarget("first", () => text, commit, { start: 5, end: 5 }),
      );
      text = change === "removed" ? null : "edited prompt";
      await session.controller.stop();
      expect(commit).not.toHaveBeenCalled();
      expect(session.controller.currentState.error).toContain("draft changed");
    },
  );

  it("retries a failed start against the draft as edited since", async () => {
    const { session, prepare } = createSession();
    prepare.mockRejectedValueOnce(new Error("model unavailable"));
    let text = "first";
    const commit = vi.fn();
    await session.start(createVoiceInputTarget("first", () => text, commit, { start: 5, end: 5 }));
    expect(session.controller.currentState.phase).toBe("error");
    text = "first draft";
    await session.retry();
    await session.controller.stop();
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(commit).toHaveBeenCalledWith("first spoken text draft", { start: 17, end: 17 });
  });

  it("finishes the original draft at the recording limit while it is off screen", async () => {
    const { session, recorder } = createSession();
    const commit = vi.fn();
    await session.start(
      createVoiceInputTarget("first", () => "first", commit, { start: 5, end: 5 }),
    );
    await session.controller.handleRecorderStatus({
      isFinished: true,
      hasError: false,
      error: null,
      url: recorder.uri,
    });
    expect(commit).toHaveBeenCalledWith("first spoken text", { start: 17, end: 17 });
    expect(session.controller.currentState.phase).toBe("idle");
  });

  it("stops recording when its queued edit is discarded", async () => {
    const { session, recorder } = createSession();
    const commit = vi.fn();
    let draft: string | null = "queued prompt";
    const ownerKey = "thread~queued-edit~run";
    await session.start(
      createVoiceInputTarget(ownerKey, () => draft, commit, { start: 13, end: 13 }),
    );
    session.cancel(ownerKey);
    draft = null;
    await session.controller.stop();
    expect(recorder.stop).toHaveBeenCalledTimes(1);
    expect(session.controller.currentState).toEqual({
      phase: "idle",
      error: null,
      errorAction: null,
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it("keeps another prompt's recording when a queued edit is discarded", async () => {
    const { session, recorder } = createSession();
    const commit = vi.fn();
    await session.start(
      createVoiceInputTarget("other prompt", () => "hello", commit, { start: 5, end: 5 }),
    );
    session.cancel("thread~queued-edit~run");
    expect(recorder.stop).not.toHaveBeenCalled();
    expect(session.controller.currentState.phase).toBe("recording");
    await session.controller.stop();
    expect(commit).toHaveBeenCalledWith("hello spoken text", { start: 17, end: 17 });
  });

  it("waits for canceled native work before starting a recording for another draft", async () => {
    const preparation = Promise.withResolvers<PreparedVoiceTranscription>();
    const preparationEntered = Promise.withResolvers<void>();
    const { session, recorder, prepare } = createSession();
    prepare.mockImplementationOnce(() => {
      preparationEntered.resolve();
      return preparation.promise;
    });
    const oldCommit = vi.fn();
    const nextCommit = vi.fn();
    const firstStart = session.start(
      createVoiceInputTarget("first", () => "first", oldCommit, { start: 5, end: 5 }),
    );
    await preparationEntered.promise;
    session.cancel("first");
    const nextStart = session.start(
      createVoiceInputTarget("second", () => "second", nextCommit, { start: 6, end: 6 }),
    );
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(recorder.record).not.toHaveBeenCalled();
    preparation.resolve({ locale: "en-US", transcribe: async () => "old transcript" });
    await firstStart;
    await nextStart;
    await session.controller.stop();
    expect(recorder.record).toHaveBeenCalledTimes(1);
    expect(oldCommit).not.toHaveBeenCalled();
    expect(nextCommit).toHaveBeenCalledWith("second spoken text", { start: 18, end: 18 });
  });

  it("ends a hands-free recording after a pause, or gives up when nothing is said", async () => {
    vi.useFakeTimers();
    try {
      let sample: VoiceRecordingSample = { durationMillis: 0, metering: -100 };
      const { session } = createSession({ sampleRecording: () => sample });
      const commit = vi.fn();
      const onNoSpeech = vi.fn();
      const target = () => ({
        ...createVoiceInputTarget("talk", () => "", commit, { start: 0, end: 0 }),
        onNoSpeech,
      });
      const tick = (durationMillis: number, metering: number) => {
        sample = { durationMillis, metering };
        vi.advanceTimersByTime(80);
      };

      const stop = vi.spyOn(session.controller, "stop");
      await session.start(target());
      // Words, with the dips between them that set the room's level.
      for (let ms = 80; ms <= 1_000; ms += 80) tick(ms, ms % 160 === 0 ? -10 : -40);
      tick(1_800, -100);
      expect(stop).not.toHaveBeenCalled();
      tick(2_600, -100);
      expect(stop).toHaveBeenCalledOnce();
      await stop.mock.results[0]!.value;
      expect(commit).toHaveBeenCalledWith("spoken text", expect.anything());
      expect(onNoSpeech).not.toHaveBeenCalled();

      await session.start(target());
      tick(15_100, -100);
      expect(onNoSpeech).toHaveBeenCalledOnce();
      expect(session.getSnapshot().state.phase).toBe("idle");
      expect(commit).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds the screen awake and meters only while recording", async () => {
    vi.useFakeTimers();
    try {
      let sample: VoiceRecordingSample = { durationMillis: 0, metering: -100 };
      const { session, keepAwake, releaseKeepAwake, publishAudioLevels } = createSession({
        sampleRecording: () => sample,
      });
      const snapshots: number[] = [];
      session.subscribe(() => snapshots.push(session.getSnapshot().elapsedSeconds));

      await session.start(
        createVoiceInputTarget("first", () => "first", vi.fn(), { start: 5, end: 5 }),
      );
      expect(session.getSnapshot().state.phase).toBe("recording");
      expect(keepAwake).toHaveBeenCalledTimes(1);
      // Silence on a silent history publishes nothing.
      expect(publishAudioLevels).not.toHaveBeenCalled();

      sample = { durationMillis: 2_400, metering: 0 };
      vi.advanceTimersByTime(80);
      expect(session.getSnapshot().elapsedSeconds).toBe(2);
      expect(publishAudioLevels).toHaveBeenLastCalledWith(expect.arrayContaining([1]));

      await session.controller.stop();
      expect(releaseKeepAwake).toHaveBeenCalledTimes(1);
      const publishedLevels = publishAudioLevels.mock.calls.length;
      const publishedSnapshots = snapshots.length;
      vi.advanceTimersByTime(800);
      expect(publishAudioLevels).toHaveBeenCalledTimes(publishedLevels);
      expect(snapshots).toHaveLength(publishedSnapshots);
      // The finished recording's time stays readable until the next one starts.
      expect(session.getSnapshot().elapsedSeconds).toBe(2);

      sample = { durationMillis: 0, metering: -100 };
      await session.start(
        createVoiceInputTarget("first", () => "first", vi.fn(), { start: 5, end: 5 }),
      );
      expect(session.getSnapshot().elapsedSeconds).toBe(0);
      expect(publishAudioLevels).toHaveBeenLastCalledWith(expect.not.arrayContaining([1]));
      expect(keepAwake).toHaveBeenCalledTimes(2);
      session.dispose();
      expect(releaseKeepAwake).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cues once audio is captured and once when listening stops", async () => {
    vi.useFakeTimers();
    try {
      const cueListening = vi.fn();
      let sample: VoiceRecordingSample = { durationMillis: 0, metering: -100 };
      const { session } = createSession({ cueListening, sampleRecording: () => sample });
      const target = createVoiceInputTarget("first", () => "", vi.fn(), { start: 0, end: 0 });

      await session.start(target);
      expect(cueListening).not.toHaveBeenCalled();
      sample = { durationMillis: 80, metering: -100 };
      vi.advanceTimersByTime(160);
      expect(cueListening.mock.calls).toEqual([[true]]);
      await session.controller.stop();
      expect(cueListening.mock.calls).toEqual([[true], [false]]);

      // A microphone that never delivered audio never said "talk now", so it stays quiet.
      sample = { durationMillis: 0, metering: -100 };
      await session.start(target);
      session.controller.cancel();
      expect(cueListening.mock.calls).toEqual([[true], [false]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends once the transcript is in the draft, and never after a cancel or a refused transcript", async () => {
    const { session } = createSession();
    let text = "first";
    const order: string[] = [];
    const commit = vi.fn((next: string) => {
      text = next;
      order.push("commit");
    });
    const submit = vi.fn(() => order.push(`submit ${text}`));
    const target = () => createVoiceInputTarget("first", () => text, commit, { start: 5, end: 5 });

    await session.start(target());
    expect(session.queueSubmission("other", submit)).toBe(false);
    expect(session.queueSubmission("first", submit)).toBe(true);
    expect(session.queueSubmission("first", submit)).toBe(false);
    expect(session.getSnapshot().sendQueued).toBe(true);
    await vi.waitFor(() => expect(session.controller.currentState.phase).toBe("idle"));
    expect(order).toEqual(["commit", "submit first spoken text"]);
    expect(session.getSnapshot().sendQueued).toBe(false);

    // The checkmark first, then Send while it transcribes or cleans up.
    text = "first";
    await session.start(target());
    const finishing = session.controller.stop();
    expect(session.controller.currentState.phase).toBe("transcribing");
    expect(session.queueSubmission("first", submit)).toBe(true);
    await finishing;
    expect(submit).toHaveBeenCalledTimes(2);

    await session.start(target());
    session.queueSubmission("first", submit);
    session.cancel("first");
    await vi.waitFor(() => expect(session.controller.currentState.phase).toBe("idle"));
    expect(session.getSnapshot().sendQueued).toBe(false);

    await session.start(target());
    session.queueSubmission("first", submit);
    text = "edited";
    await vi.waitFor(() => expect(session.controller.currentState.phase).toBe("error"));
    expect(submit).toHaveBeenCalledTimes(2);
    expect(session.getSnapshot().sendQueued).toBe(false);
    expect(session.queueSubmission("first", submit)).toBe(false);
  });

  it("publishes which owners are focused", () => {
    const { session } = createSession();
    const listener = vi.fn();
    session.subscribe(listener);
    session.setOwnerFocused("first", true);
    session.setOwnerFocused("first", true);
    expect(session.getSnapshot().focusedOwners).toEqual(new Set(["first"]));
    expect(listener).toHaveBeenCalledTimes(1);
    session.setOwnerFocused("first", false);
    expect(session.getSnapshot().focusedOwners.size).toBe(0);
  });
});
