import { DEFAULT_RETURN_BLINK_COUNT, DEFAULT_RETURN_PULSE_MS } from "../home/return-pulse";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";
import { msg, useGT, useMessages } from "gt-react-native";
import { useAtomValue } from "@effect/atom-react";
import type { SidebarProjectGroupingMode } from "@t3tools/contracts/settings";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ListChoiceRow as SettingsChoiceRow } from "../../components/ui/ListChoiceRow";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import {
  mobileProjectGroupingModePatch,
  resolveMobileProjectGroupingSettings,
} from "../../state/project-grouping";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAdaptiveWorkspaceLayout } from "../layout/AdaptiveWorkspaceLayout";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { ThreadListLayoutSettingsSection } from "./ThreadListLayoutSettingsSection";
import { WorkingSectionSettings } from "./ThreadSettingsSections";

const GROUPING_OPTIONS: ReadonlyArray<{
  readonly mode: SidebarProjectGroupingMode;
  readonly label: string;
  readonly description: string;
}> = [
  {
    mode: "repository",
    label: msg("Group by repository"),
    description: msg("Matching repositories appear as one project."),
  },
  {
    mode: "repository_path",
    label: msg("Group by repository path"),
    description: msg("Keep monorepo paths separate."),
  },
  {
    mode: "separate",
    label: msg("Keep separate"),
    description: msg("Show every workspace as its own project."),
  },
];

export function SettingsWorkspaceRouteScreen() {
  const gt = useGT();
  const m = useMessages();
  const insets = useSafeAreaInsets();
  // Only Android phones move pinned threads out of the list, so only they get the layouts.
  const workspaceLayout = useAdaptiveWorkspaceLayout();
  const showsThreadListLayouts = Platform.OS === "android" && !workspaceLayout.layout.usesSplitView;
  const preferencesResult = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const preferencesReady = AsyncResult.isSuccess(preferencesResult) && !preferencesResult.waiting;
  const count = preferencesReady
    ? (preferencesResult.value.returnBlinkCount ?? DEFAULT_RETURN_BLINK_COUNT)
    : null;
  const cycleMs = preferencesReady
    ? (preferencesResult.value.returnPulseMs ?? DEFAULT_RETURN_PULSE_MS)
    : null;
  const fullWidth = preferencesReady && preferencesResult.value.returnPulseFullWidth === true;
  const speeds = [
    [1500, gt`Slow`],
    [750, gt`Normal`],
    [500, gt`Fast`],
  ] as const;
  const shapes = [
    [false, gt`Rounded corners`],
    [true, gt`Edge to edge`],
  ] as const;
  const selectedMode = AsyncResult.isSuccess(preferencesResult)
    ? resolveMobileProjectGroupingSettings(preferencesResult.value).sidebarProjectGroupingMode
    : null;

  return (
    <SettingsScreen title={gt`Workspace`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection title={gt`Navigation`}>
          <SettingsRow
            icon="line.3.horizontal"
            label={gt`Navigation tabs`}
            target="SettingsNavigation"
          />
        </SettingsSection>
        <SettingsSection title={gt`Project grouping`}>
          {GROUPING_OPTIONS.map((option, index) => (
            <SettingsChoiceRow
              key={option.mode}
              label={m(option.label)}
              description={m(option.description)}
              selected={selectedMode === option.mode}
              separated={index > 0}
              disabled={!preferencesReady}
              onPress={() => {
                void savePreferences(mobileProjectGroupingModePatch(option.mode));
              }}
            />
          ))}
        </SettingsSection>
        <WorkingSectionSettings />
        {showsThreadListLayouts ? <ThreadListLayoutSettingsSection /> : null}
        <SettingsSection title={gt`Thread list`}>
          <SettingsRow icon="text.alignleft" label={gt`Thread rows`} target="SettingsThreadRows" />
        </SettingsSection>
        <SettingsSection
          title={gt`Back to the thread list`}
          footer={gt`When you go back, the thread you just left pulses in your theme's accent color so you can find it. Turn on scrolling to bring it into view if it moved.`}
        >
          <SettingsSwitchRow
            icon="arrow.up"
            label={gt`Scroll to the last thread`}
            value={preferencesReady && preferencesResult.value.scrollToThreadOnBack === true}
            onValueChange={(value) => void savePreferences({ scrollToThreadOnBack: value })}
          />
        </SettingsSection>
        <SettingsSection title={gt`Number of pulses`}>
          {[0, 1, 3, 5, 10].map((value, index) => (
            <SettingsChoiceRow
              key={value}
              label={value === 0 ? gt`Off` : String(value)}
              selected={count === value}
              separated={index > 0}
              disabled={!preferencesReady}
              onPress={() => void savePreferences({ returnBlinkCount: value })}
            />
          ))}
        </SettingsSection>
        {count !== 0 && (
          <>
            <SettingsSection title={gt`Pulse speed`}>
              {speeds.map(([value, label], index) => (
                <SettingsChoiceRow
                  key={value}
                  label={label}
                  selected={cycleMs === value}
                  separated={index > 0}
                  disabled={!preferencesReady}
                  onPress={() => void savePreferences({ returnPulseMs: value })}
                />
              ))}
            </SettingsSection>
            <SettingsSection title={gt`Highlight shape`}>
              {shapes.map(([value, label], index) => (
                <SettingsChoiceRow
                  key={String(value)}
                  label={label}
                  selected={fullWidth === value}
                  separated={index > 0}
                  disabled={!preferencesReady}
                  onPress={() => void savePreferences({ returnPulseFullWidth: value })}
                />
              ))}
            </SettingsSection>
          </>
        )}
      </ScrollView>
    </SettingsScreen>
  );
}
