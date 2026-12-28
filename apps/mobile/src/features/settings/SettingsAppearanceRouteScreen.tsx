import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react-native";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { saveMobilePreferences, usageLimitsShowUsedAtom } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import {
  PromptFanSection,
  AndroidNavigationAppearanceSection,
} from "./appearance/sections/AndroidNavigationAppearanceSection";
import { CodeAppearanceSection } from "./appearance/sections/CodeAppearanceSection";
import { TerminalAppearanceSection } from "./appearance/sections/TerminalAppearanceSection";
import { TextAppearanceSection } from "./appearance/sections/TextAppearanceSection";
import { ThemeAppearanceSection } from "./appearance/sections/ThemeAppearanceSection";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

export function SettingsAppearanceRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const widgets =
    Platform.OS === "android"
      ? requireOptionalNativeModule<{ openWidgetDefaults?: () => void }>("T3WidgetExpiry")
      : null;
  const showUsed = useAtomValue(usageLimitsShowUsedAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);

  return (
    <SettingsScreen title={gt`Appearance`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 18) + 18,
        }}
      >
        <ThemeAppearanceSection />
        {widgets?.openWidgetDefaults ? (
          <SettingsSection title={gt`Home screen`}>
            <SettingsRow
              icon="gearshape"
              label={gt`Widget defaults`}
              onPress={() => widgets.openWidgetDefaults?.()}
            />
          </SettingsSection>
        ) : null}
        <PromptFanSection />
        {Platform.OS === "android" ? <AndroidNavigationAppearanceSection /> : null}
        <TextAppearanceSection />
        <CodeAppearanceSection />
        <TerminalAppearanceSection />
        <SettingsSection>
          <SettingsSwitchRow
            label={gt`Show usage consumed`}
            subtitle={gt`Fill usage limit bars from 0% to 100% used instead of draining the remaining allowance.`}
            disabled={showUsed === null}
            value={showUsed === true}
            onValueChange={(value) => void savePreferences({ usageLimitsShowUsed: value })}
          />
        </SettingsSection>
      </ScrollView>
    </SettingsScreen>
  );
}
