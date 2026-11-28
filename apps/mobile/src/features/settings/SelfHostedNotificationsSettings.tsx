import { useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { msg, useGT, useMessages } from "gt-react-native";
import { useState, useSyncExternalStore } from "react";
import { Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { getProductName } from "../../lib/branding";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import {
  DEFAULT_WAITING_REMINDER_MINUTES,
  type SelfHostedRegistrationOutcome,
  type SelfHostedTestOutcome,
  getSelfHostedNotificationStatus,
  refreshSelfHostedNotificationRegistration,
  requestSelfHostedNotificationPermission,
  sendSelfHostedTestNotification,
  subscribeSelfHostedNotificationStatus,
} from "../agent-awareness/selfHostedNotifications";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

const REMINDER_OPTIONS: ReadonlyArray<{ readonly minutes: number | null; readonly label: string }> =
  [
    { minutes: null, label: msg("Never", { $context: "waiting-thread reminder" }) },
    { minutes: 60, label: msg("After 1 hour") },
    { minutes: 120, label: msg("After 2 hours") },
    { minutes: 240, label: msg("After 4 hours") },
    { minutes: 480, label: msg("After 8 hours") },
  ];

const TEST_OUTCOME_MESSAGES: Record<SelfHostedTestOutcome["result"], string> = {
  sent: msg("Sent. It should arrive within a few seconds."),
  not_configured: msg("This computer has no Firebase key yet, so it cannot send notifications."),
  not_registered: msg("This phone is not registered there. Turn Device Notifications off and on."),
  failed: msg("Firebase refused the notification. The computer's log has the reason."),
  unreachable: msg("Could not reach this computer, or its app is too old to send notifications."),
};

/** Notification settings for builds that get pushes straight from the paired computer. */
export function SelfHostedNotificationsSettings() {
  const gt = useGT();
  const m = useMessages();
  const insets = useSafeAreaInsets();
  const status = useSyncExternalStore(
    subscribeSelfHostedNotificationStatus,
    getSelfHostedNotificationStatus,
    () => "checking" as const,
  );
  const preferencesResult = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const [testing, setTesting] = useState(false);
  const preferencesReady = AsyncResult.isSuccess(preferencesResult) && !preferencesResult.waiting;
  const stored = AsyncResult.isSuccess(preferencesResult)
    ? preferencesResult.value.waitingReminderMinutes
    : undefined;
  const reminderMinutes = stored === undefined ? DEFAULT_WAITING_REMINDER_MINUTES : stored;
  const enabled = status === "enabled";

  const reportUnavailable = (noPushAddress: boolean) => {
    Dialog.alert(
      gt("Notifications unavailable"),
      noPushAddress
        ? gt(
            "This phone could not get a push address from Google. The app build may have no Firebase configuration, or Google Play services is unavailable.",
          )
        : gt("Could not enable notifications."),
    );
  };
  // Runs a registration and explains the outcomes the switch alone cannot show.
  const register = (registration: Promise<SelfHostedRegistrationOutcome>) =>
    registration.then(
      (outcome) => {
        if (outcome === "no-push-token") reportUnavailable(true);
      },
      () => reportUnavailable(false),
    );

  const handleNotificationsChange = (next: boolean) => {
    if (next) {
      void register(requestSelfHostedNotificationPermission());
      return;
    }
    Dialog.alert(
      gt("Disable notifications"),
      gt("Open Android settings to disable notifications for {product}.", {
        product: getProductName(),
      }),
      [
        { text: gt("Cancel"), style: "cancel" },
        { text: gt("Open Settings"), onPress: () => void Linking.openSettings() },
      ],
    );
  };

  const selectReminder = async (minutes: number | null) => {
    await savePreferences({ waitingReminderMinutes: minutes });
    // The computer keeps the interval; registering again hands it the new one.
    await register(refreshSelfHostedNotificationRegistration());
  };

  const sendTest = async () => {
    setTesting(true);
    const outcomes = await sendSelfHostedTestNotification();
    setTesting(false);
    Dialog.alert(
      gt("Test notification"),
      outcomes.length === 0
        ? gt("No computer is connected directly. Connect to one and try again.")
        : outcomes
            .map((outcome) =>
              outcomes.length === 1
                ? m(TEST_OUTCOME_MESSAGES[outcome.result])
                : `${outcome.environmentLabel}: ${m(TEST_OUTCOME_MESSAGES[outcome.result])}`,
            )
            .join("\n\n"),
    );
  };

  return (
    <SettingsScreen title={gt("Notifications")}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection title={gt("Agent activity")}>
          <SettingsSwitchRow
            icon="bell.badge"
            label={gt("Device Notifications")}
            subtitle={
              status === "unsupported"
                ? gt("Unavailable in this app build")
                : gt("When an agent finishes, fails, asks a question or needs approval")
            }
            disabled={status === "checking" || status === "unsupported"}
            value={enabled}
            onValueChange={handleNotificationsChange}
          />
          <SettingsRow
            icon="arrow.up.circle"
            label={testing ? gt("Sending…") : gt("Send test notification")}
            disabled={!enabled || testing}
            onPress={() => void sendTest()}
          />
          <SettingsRow
            icon="slider.horizontal.3"
            label={gt("Sounds and silencing")}
            value={gt("Alerts, finished and reminders each have their own Android setting")}
            valuePosition="below"
            onPress={() => void Linking.openSettings()}
          />
        </SettingsSection>
        <SettingsSection title={gt("Remind me about waiting threads")}>
          {REMINDER_OPTIONS.map((option, index) => (
            <ListChoiceRow
              key={option.minutes ?? "never"}
              label={m(option.label)}
              selected={reminderMinutes === option.minutes}
              separated={index > 0}
              disabled={!enabled || !preferencesReady}
              onPress={() => void selectReminder(option.minutes)}
            />
          ))}
        </SettingsSection>
        <Text className="px-2 text-sm text-foreground-muted">
          {gt(
            "One reminder lists every thread that has waited on you that long: finished, failed, or asking for input or approval. Opening a thread restarts its wait, and each wait reminds once. Settled, snoozed and archived threads never remind.",
          )}
        </Text>
      </ScrollView>
    </SettingsScreen>
  );
}
