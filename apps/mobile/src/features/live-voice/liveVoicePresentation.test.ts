import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  armPendingLiveVoiceStart,
  clearPendingLiveVoiceStart,
  PENDING_LIVE_VOICE_LAUNCH_TTL_MS,
  takePendingLiveVoiceStart,
} from "./liveVoiceLaunch";
import {
  formatLiveVoiceDuration,
  isLiveVoiceCallActive,
  liveVoiceStatusLabel,
  resolveLiveVoiceTaskStatus,
} from "./liveVoicePresentation";

const ENV_A = EnvironmentId.make("env-a");
const THREAD_A = ThreadId.make("thread-a");
const THREAD_B = ThreadId.make("thread-b");

afterEach(() => {
  clearPendingLiveVoiceStart();
});

describe("liveVoicePresentation", () => {
  it("formats elapsed call seconds as m:ss", () => {
    expect(formatLiveVoiceDuration(0)).toBe("0:00");
    expect(formatLiveVoiceDuration(7)).toBe("0:07");
    expect(formatLiveVoiceDuration(65)).toBe("1:05");
    expect(formatLiveVoiceDuration(-4)).toBe("0:00");
  });

  it("derives status labels and active state across phases", () => {
    expect(isLiveVoiceCallActive("idle")).toBe(false);
    expect(isLiveVoiceCallActive("error")).toBe(false);
    expect(isLiveVoiceCallActive("connecting")).toBe(true);
    expect(isLiveVoiceCallActive("listening")).toBe(true);
    expect(isLiveVoiceCallActive("speaking")).toBe(true);
    expect(liveVoiceStatusLabel("listening", true)).toBe("Muted");
    expect(liveVoiceStatusLabel("speaking", false)).toBe("Speaking");
    expect(liveVoiceStatusLabel("connecting", false)).toBe("Connecting…");
  });

  it("prioritizes pending approvals and questions in task status", () => {
    const approval = resolveLiveVoiceTaskStatus({
      threadTitle: "Refactor auth",
      activeThreadBusy: true,
      isCompacting: false,
      hasPendingApproval: true,
      hasPendingUserInput: true,
      pendingBackgroundTaskCount: 1,
      queuedCount: 2,
    });
    expect(approval).toEqual({
      label: "Approval needed",
      detail: "Refactor auth",
      tone: "attention",
    });

    const working = resolveLiveVoiceTaskStatus({
      threadTitle: "Refactor auth",
      activeThreadBusy: true,
      isCompacting: false,
      hasPendingApproval: false,
      hasPendingUserInput: false,
      pendingBackgroundTaskCount: 0,
      queuedCount: 0,
    });
    expect(working.tone).toBe("working");
    expect(working.label).toBe("Agent working");
  });
});

describe("liveVoiceLaunch", () => {
  it("consumes an armed launch once for the matching persisted thread", () => {
    armPendingLiveVoiceStart(
      { environmentId: ENV_A, threadId: THREAD_A, view: "focus", source: "assistant" },
      1_000,
    );
    expect(takePendingLiveVoiceStart(ENV_A, THREAD_B, 1_500)).toBeNull();
    expect(takePendingLiveVoiceStart(ENV_A, THREAD_A, 1_500)).toEqual({
      environmentId: ENV_A,
      threadId: THREAD_A,
      view: "focus",
      source: "assistant",
      armedAt: 1_000,
    });
    expect(takePendingLiveVoiceStart(ENV_A, THREAD_A, 1_600)).toBeNull();
  });

  it("expires stale armed launches after the TTL", () => {
    armPendingLiveVoiceStart(
      { environmentId: ENV_A, threadId: THREAD_A, view: "dock", source: "composer" },
      1_000,
    );
    expect(
      takePendingLiveVoiceStart(ENV_A, THREAD_A, 1_000 + PENDING_LIVE_VOICE_LAUNCH_TTL_MS + 1),
    ).toBeNull();
  });
});
