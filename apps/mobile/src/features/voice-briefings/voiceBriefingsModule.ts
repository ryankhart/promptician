// Custom build: voice briefings' Android side (modules/t3-voice-briefings). Null on other platforms.
import { requireOptionalNativeModule } from "expo";
import { AppRegistry } from "react-native";

export interface VoiceBriefingsModule {
  /** "call", "silent" (silent or vibrate) or "dnd" (any Do not disturb), or null when it may speak. */
  speechBlocker(): string | null;
  /** Shows the ongoing notification and keeps the app running off screen; false if Android refused. */
  startService(title: string, text: string): boolean;
  stopService(): void;
  isServiceRunning(): boolean;
  /** The notification's Turn off button. */
  addListener(event: "onTurnOff", listener: () => void): { remove(): void };
}

export const voiceBriefingsModule =
  requireOptionalNativeModule<VoiceBriefingsModule>("T3VoiceBriefings");

// React Native stops JavaScript timers while the app is off screen unless a headless task runs.
// The native side starts this one with the background service and finishes it when the service
// stops; it never ends by itself, so briefings' waits keep working with the screen off.
if (voiceBriefingsModule) {
  AppRegistry.registerHeadlessTask(
    "VoiceBriefingsKeepAlive",
    () => () => new Promise<void>(() => {}),
  );
}
