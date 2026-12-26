// Custom build: Settings > Voice > Voice briefings (Android).
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Notifications from "expo-notifications";
import { useGT } from "gt-react-native";
import { Platform } from "react-native";

import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsSection } from "../settings/components/SettingsSection";
import { SettingsSwitchRow } from "../settings/components/SettingsSwitchRow";
import { voiceBriefingSettingsFrom } from "./VoiceBriefingsCoordinator";
import { voiceBriefingsModule } from "./voiceBriefingsModule";

export function VoiceBriefingsSection() {
  const gt = useGT();
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const preferences = useAtomValue(mobilePreferencesAtom);
  if (Platform.OS !== "android" || voiceBriefingsModule === null) return null;
  const settings = voiceBriefingSettingsFrom(
    AsyncResult.isSuccess(preferences) ? preferences.value : null,
  );
  return (
    <SettingsSection
      title={gt`Voice briefings`}
      footer={gt`Briefings use your Read aloud voice from the PC, so they need a direct Tailscale connection to it. While they're on, a notification keeps the app running in the background, with a Turn off button; if notifications aren't allowed, they speak only while the app is open. Swiping the app away stops them until you open it again.`}
    >
      <SettingsSwitchRow
        icon="speaker.wave.2"
        label={gt`Speak updates aloud`}
        subtitle={gt`Says when a thread finishes ("Fix the login page finished.") or needs you, and reads the question when one asks you something, even with the screen off. Stays quiet during calls, on silent or vibrate, and in Do not disturb, and for the thread you have open.`}
        value={settings.enabled}
        onValueChange={(value) => {
          // Asked first, so the background notification (with Turn off) can show right away.
          const ready = value
            ? Notifications.requestPermissionsAsync().catch(() => null)
            : Promise.resolve(null);
          void ready.then(() => savePreferences({ voiceBriefingsEnabled: value }));
        }}
      />
      <SettingsSwitchRow
        icon="mic"
        label={gt`Listen for my answer`}
        subtitle={gt`After a briefing about a finished, failed or asking thread, listens while the app is on screen and puts what you say in that thread's message box. Android doesn't let the app's speech recognition run while it's off screen.`}
        disabled={!settings.enabled}
        value={settings.listen}
        onValueChange={(value) => {
          void savePreferences({ voiceBriefingsListen: value });
        }}
      />
      <SettingsSwitchRow
        icon="arrow.up.circle"
        label={gt`Send my spoken answer`}
        subtitle={gt`Sends what you said instead of leaving it as a draft, for finished or failed threads, when it heard at least two clear words and the message box was empty. Answers to a question card always stay drafts. It says Sent or Left as a draft.`}
        disabled={!settings.enabled || !settings.listen}
        value={settings.send}
        onValueChange={(value) => {
          void savePreferences({ voiceBriefingsSend: value });
        }}
      />
    </SettingsSection>
  );
}
