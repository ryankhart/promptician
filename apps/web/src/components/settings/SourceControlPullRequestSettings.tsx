import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { ScopedSwitch } from "./ScopedSwitch";
import { SettingResetButton, SettingsRow, SettingsSection } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

export function SourceControlPullRequestSettingsSection() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const defaultValue = DEFAULT_UNIFIED_SETTINGS.createGitHubPullRequestsAsDraft;

  return (
    <SettingsSection id="source-control-pull-requests" title={gt`Pull requests`}>
      <SettingsRow
        serverScoped
        settingKeys={["createGitHubPullRequestsAsDraft"]}
        {...searchableSetting("create-github-pull-requests-as-draft")}
        description={gt`Start new GitHub pull requests as drafts. Mark them ready for review when you have finished iterating.`}
        resetAction={
          settings.createGitHubPullRequestsAsDraft !== defaultValue ? (
            <SettingResetButton
              ariaLabel={gt`Reset draft pull requests to default`}
              onClick={() => updateSettings({ createGitHubPullRequestsAsDraft: defaultValue })}
            />
          ) : null
        }
        control={
          <ScopedSwitch
            settingKeys={["createGitHubPullRequestsAsDraft"]}
            checked={settings.createGitHubPullRequestsAsDraft}
            onCheckedChange={(checked) =>
              updateSettings({ createGitHubPullRequestsAsDraft: Boolean(checked) })
            }
            aria-label={gt`Create GitHub pull requests as drafts`}
          />
        }
      />
    </SettingsSection>
  );
}
