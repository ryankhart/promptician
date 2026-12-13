import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const SOUND_SECONDS = 0.6;

const audio = { currentTime: 0, started: 0 };

class FakeAudioContext {
  state = "running";
  destination = {};
  get currentTime() {
    return audio.currentTime;
  }
  resume() {
    return Promise.resolve();
  }
  decodeAudioData() {
    return Promise.resolve({ duration: SOUND_SECONDS });
  }
  createBufferSource() {
    return {
      buffer: null,
      connect() {},
      start() {
        audio.started += 1;
      },
    };
  }
}

async function loadUnlocked() {
  const notifications = await import("./threadNotifications");
  notifications.unlockNotificationAudio();
  return notifications;
}

beforeEach(() => {
  vi.resetModules();
  audio.currentTime = 0;
  audio.started = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(0) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("playNotificationSound", () => {
  it("preloads both sounds on unlock and reuses them for playback", async () => {
    const { unlockNotificationAudio, playNotificationSound } = await loadUnlocked();
    expect(fetch).toHaveBeenCalledTimes(2);
    unlockNotificationAudio();
    await playNotificationSound("completion", () => true);
    await playNotificationSound("input", () => true);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(audio.started).toBe(2);
  });
});

it("switches alert channels together while retaining event and privacy preferences", async () => {
  const { threadAlertMode, threadAlertPatch } = await import("./threadNotifications");
  const settings = {
    ...DEFAULT_CLIENT_SETTINGS,
    desktopNotifications: {
      ...DEFAULT_CLIENT_SETTINGS.desktopNotifications,
      showContext: false,
      events: { ...DEFAULT_CLIENT_SETTINGS.desktopNotifications.events, failure: false },
    },
  };
  expect(threadAlertMode(settings)).toBe("chime");
  for (const [mode, enabled, soundEnabled, chime] of [
    ["notifications-and-sound", true, true, false],
    ["notifications", true, false, false],
    ["sound", false, true, false],
    ["chime", false, false, true],
    ["off", false, false, false],
  ] as const) {
    Object.assign(settings, threadAlertPatch(settings, mode));
    expect(threadAlertMode(settings)).toBe(mode);
    expect(settings.soundNotificationsEnabled).toBe(chime);
    expect(settings.desktopNotifications).toMatchObject({
      enabled,
      soundEnabled,
      showContext: false,
      events: { failure: false },
    });
  }
});
