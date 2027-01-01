import { useGT } from "gt-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { SettingsScreen } from "./components/SettingsScreen";
import { LanguageSettingsSection } from "./SettingsLanguageRouteScreen";
import {
  NewThreadButtonSettingsSection,
  NewThreadSettingsSection,
  SidebarSettings,
} from "./ThreadSettingsSections";

export function SettingsProjectGroupingRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();

  return (
    <SettingsScreen title={gt`General`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <LanguageSettingsSection />
        <SidebarSettings />
        <NewThreadSettingsSection />
        <NewThreadButtonSettingsSection />
      </ScrollView>
    </SettingsScreen>
  );
}
