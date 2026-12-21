import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import { T, useGT } from "gt-react";

import { Switch } from "../ui/switch";
import { NotificationSettings } from "./NotificationSettings";
import {
  SettingResetButton,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

export function NotificationsSettingsPanel() {
  const gt = useGT();
  const setting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();

  return (
    <SettingsPageContainer>
      <SettingsSection
        id="notifications"
        title={gt`Desktop & sound`}
        description={gt`Choose how this device alerts you when threads finish, fail, or need input.`}
      >
        <NotificationSettings />
      </SettingsSection>

      <SettingsSection id="in-app-notifications-section" title={gt`In-app`}>
        <SettingsRow
          {...setting("in-app-notifications")}
          description={
            <T>
              Show a toast when another thread finishes, fails, or needs input or approval while
              this app has focus.
            </T>
          }
          resetAction={
            settings.inAppNotificationsEnabled !==
            DEFAULT_UNIFIED_SETTINGS.inAppNotificationsEnabled ? (
              <SettingResetButton
                ariaLabel={gt`Reset in-app notifications to default`}
                onClick={() =>
                  updateSettings({
                    inAppNotificationsEnabled: DEFAULT_UNIFIED_SETTINGS.inAppNotificationsEnabled,
                  })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={settings.inAppNotificationsEnabled}
              onCheckedChange={(checked) => updateSettings({ inAppNotificationsEnabled: checked })}
              aria-label={gt`In-app notifications`}
            />
          }
        />
      </SettingsSection>
    </SettingsPageContainer>
  );
}
