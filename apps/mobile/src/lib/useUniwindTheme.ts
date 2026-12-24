import { useAppearancePreferences } from "../features/settings/appearance/AppearancePreferencesProvider";
import { DEFAULT_MOBILE_THEME_ID, type MobileThemeVariables } from "./mobileTheme";

export function useUniwindTheme(): MobileThemeVariables {
  return useAppearancePreferences().themeVariables;
}

export function useDefaultSelectionGradient() {
  const { themeId, themeAppearance } = useAppearancePreferences();
  if (themeId !== DEFAULT_MOBILE_THEME_ID) return undefined;
  return themeAppearance === "dark"
    ? "linear-gradient(115deg, #3d2b64, #28203d 85%)"
    : "linear-gradient(115deg, #e8ddfc, #ede6fa 85%)";
}
