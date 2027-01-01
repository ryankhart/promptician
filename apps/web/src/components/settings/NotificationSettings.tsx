import { useGT, useMessages } from "gt-react";

import { useState } from "react";

import { playTurnCompletionSound } from "../../audio/turnChime";
import {
  requestBrowserNotificationPermission,
  showBrowserNotificationTest,
} from "../../browserNotifications";
import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import {
  hasDesktopNotifications,
  NOTIFICATION_MODE_LABELS,
  playNotificationSound,
  systemAlertSettings,
  threadAlertMode,
  threadAlertPatch,
  unlockNotificationAudio,
} from "../../threadNotifications";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

export function NotificationSettings() {
  const searchableSetting = useSearchableSetting();
  const gt = useGT();
  const m = useMessages();
  const mode = useClientSettings(threadAlertMode);
  const settings = useClientSettings(systemAlertSettings);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const system = mode !== "chime" && hasDesktopNotifications(mode);
  const events = {
    approval: gt`Approval needed`,
    input: gt`Input needed`,
    completion: gt`Thread completed`,
    failure: gt`Thread failed`,
  };
  const description = system
    ? gt`System notifications appear when the app is in the background.`
    : mode === "chime"
      ? gt`Play a chime when a background thread finishes a turn. The thread you are looking at stays quiet.`
      : mode === "sound"
        ? gt`Play a sound when a thread finishes, fails, or needs input or approval, even while you use the app.`
        : gt`System notifications and sounds are off. In-app notifications are separate.`;

  async function select(value: keyof typeof NOTIFICATION_MODE_LABELS) {
    setMessage(null);
    setBusy(true);
    try {
      if (value === "sound") unlockNotificationAudio();
      let blocked = false;
      if (
        value !== "chime" &&
        hasDesktopNotifications(value) &&
        !window.desktopBridge?.notifications
      ) {
        const permission = await requestBrowserNotificationPermission().catch(() => "unsupported");
        if (permission !== "granted") {
          blocked = true;
          setMessage(
            permission === "unsupported"
              ? gt`Notifications are unavailable in this browser. Sound only is still available.`
              : gt`Allow notifications in your browser or system settings, then choose this option again. Sound only is still available.`,
          );
        }
      }
      if (!blocked) {
        await updateClientSettings((current) => threadAlertPatch(current, value));
      }
    } catch {
      setMessage(gt`Setting not saved`);
    }
    setBusy(false);
  }

  async function test() {
    setMessage(null);
    if (mode === "off") return;
    if (mode === "chime") return playTurnCompletionSound();
    if (mode === "sound") {
      unlockNotificationAudio();
      await playNotificationSound("completion", () => true);
      return;
    }
    const options = { silent: mode === "notifications" };
    const bridge = window.desktopBridge?.notifications;
    const result = bridge
      ? await bridge.showTest(options).catch(() => "failed")
      : showBrowserNotificationTest(options);
    setMessage(
      result === "shown"
        ? gt`Test sent. Check Notification Center.`
        : gt`Could not show the test notification. Check notification permissions.`,
    );
  }

  return (
    <SettingsRow
      {...searchableSetting("thread-notifications")}
      description={description}
      status={message && <span role="status">{message}</span>}
      control={
        <div className="flex w-full items-center gap-2">
          <Select<keyof typeof NOTIFICATION_MODE_LABELS>
            value={mode}
            disabled={busy}
            onValueChange={(value) => {
              if (value !== null) void select(value);
            }}
          >
            <SelectTrigger
              size="sm"
              className="min-w-0 flex-1 sm:w-56 sm:flex-none"
              aria-label={gt`Thread notifications`}
            >
              <SelectValue>{m(NOTIFICATION_MODE_LABELS[mode])}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {Object.entries(NOTIFICATION_MODE_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {m(label)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || mode === "off"}
            onClick={() => void test()}
          >
            {gt`Test`}
          </Button>
        </div>
      }
    >
      {settings.enabled && (
        <div className="mt-2 grid gap-x-6 gap-y-2.5 border-t border-border/50 pt-3 sm:grid-cols-2">
          {(Object.keys(events) as Array<keyof typeof events>).map((event) => (
            <label key={event} className="flex items-center gap-2 text-xs text-foreground">
              <Switch
                checked={settings.events[event]}
                onCheckedChange={(checked) =>
                  void updateClientSettings(({ desktopNotifications: current }) => ({
                    desktopNotifications: {
                      ...current,
                      events: { ...current.events, [event]: checked },
                    },
                  }))
                }
              />
              {events[event]}
            </label>
          ))}
          <label className="flex items-center gap-2 text-xs text-foreground sm:col-span-2">
            <Switch
              checked={settings.showContext}
              onCheckedChange={(checked) =>
                void updateClientSettings(({ desktopNotifications: current }) => ({
                  desktopNotifications: { ...current, showContext: checked },
                }))
              }
            />
            {gt`Show thread names and previews`}
          </label>
        </div>
      )}
    </SettingsRow>
  );
}
