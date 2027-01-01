import type { CSSProperties } from "react";
import { useRef, useState } from "react";
import { msg, useGT, useMessages } from "gt-react";
import {
  DEFAULT_APP_ICON_SELECTION,
  DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE,
  DEFAULT_SIDEBAR_ARTWORK_SELECTION,
  DEFAULT_UNIFIED_SETTINGS,
  MAX_CUSTOM_APP_ICON_BYTES,
  MAX_CUSTOM_SIDEBAR_ARTWORK_BYTES,
  type EnvironmentIdentificationMode,
  MAX_APPEARANCE_CONTRAST,
  MAX_GLASS_OPACITY,
  MAX_PANEL_ANIMATION_DURATION_MS,
  MIN_APPEARANCE_CONTRAST,
  MIN_GLASS_OPACITY,
  MIN_PANEL_ANIMATION_DURATION_MS,
} from "@t3tools/contracts/settings";
import {
  resolveSidebarStageBackdropVariant,
  type SidebarStageBackdropVariant,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { useCustomThemes } from "../../hooks/useCustomThemes";
import { useEnvironmentIdentificationMode } from "../../hooks/useSettings";
import { useTheme } from "../../hooks/useTheme";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../hooks/useSettings";
import { isLocalSky, SKY_OPTIONS } from "../../artwork/skyArtwork";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";
import { LocalSkySettings } from "./LocalSkySettings";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { ThemeLibrary } from "./ThemeSettings";
import {
  SettingResetButton,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
import { useSearchableSetting, useSettingsSubsection } from "./settingsSearch";
import { AdvancedSettings } from "./AdvancedSettings";
import { PanelAnimationsPreview } from "./PanelAnimationsPreview";
import { TypographySection } from "./TypographySettings";

const ENVIRONMENT_IDENTIFICATION_LABELS: Record<EnvironmentIdentificationMode, string> = {
  artwork: msg("Artwork"),
  "nightly-artwork": msg("Nightly artwork"),
  "dev-artwork": msg("Dev artwork"),
  pill: msg("Version pill"),
  none: msg("None"),
};

// The default "artwork" follows the running channel, so it is labeled as that channel's art,
// or as "None" on Latest. The other channel's art is offered as a fixed choice.
function environmentIdentificationOptions(
  stageVariant: SidebarStageBackdropVariant | null,
): ReadonlyArray<readonly [EnvironmentIdentificationMode, string]> {
  if (stageVariant?.kind === "dev") {
    return [
      ["artwork", msg("Dev artwork")],
      ["nightly-artwork", msg("Nightly artwork")],
      ["pill", msg("Version pill")],
      ["none", msg("None")],
    ];
  }
  if (stageVariant?.kind === "nightly") {
    return [
      ["artwork", msg("Nightly artwork")],
      ["dev-artwork", msg("Dev artwork")],
      ["pill", msg("Version pill")],
      ["none", msg("None")],
    ];
  }
  return [
    ["artwork", msg("None")],
    ["nightly-artwork", msg("Nightly artwork")],
    ["dev-artwork", msg("Dev artwork")],
  ];
}

export function AppearanceSettingsPanel() {
  const subsection = useSettingsSubsection();
  const searchableSetting = useSearchableSetting();
  const {
    appearanceMode,
    refreshTheme,
    resolvedTheme,
    setAppearanceMode,
    setTheme,
    setThemeHalf,
    theme,
    themeHalves,
  } = useTheme();
  const gt = useGT();
  const m = useMessages();
  const customThemes = useCustomThemes();
  const [isImportThemeOpen, setIsImportThemeOpen] = useState(false);
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const environmentStageLabel = useEnvironmentStageLabel();
  const environmentStageVariant = resolveSidebarStageBackdropVariant(environmentStageLabel);
  const environmentIdentificationOptionList =
    environmentIdentificationOptions(environmentStageVariant);
  const environmentIdentificationLabel = m(
    environmentIdentificationOptionList.find(
      ([value]) => value === settings.environmentIdentificationMode,
    )?.[1] ?? ENVIRONMENT_IDENTIFICATION_LABELS[settings.environmentIdentificationMode],
  );
  const effectiveEnvironmentIdentificationMode = useEnvironmentIdentificationMode();
  const themeHidesEnvironmentArtwork =
    effectiveEnvironmentIdentificationMode === "pill" &&
    resolveSidebarStageBackdropVariant(
      environmentStageLabel,
      settings.environmentIdentificationMode,
    ) !== null;
  const environmentIdentificationDescription = themeHidesEnvironmentArtwork
    ? environmentStageVariant
      ? gt`Only built-in themes show artwork, so this theme shows the version pill.`
      : gt`Only built-in themes show artwork.`
    : environmentStageVariant
      ? gt`Choose how Dev and Nightly environments are identified.`
      : gt`Show Dev or Nightly artwork in the sidebar header.`;
  const glassOpacityRatio =
    (settings.glassOpacity - MIN_GLASS_OPACITY) / (MAX_GLASS_OPACITY - MIN_GLASS_OPACITY);
  const glassOpacitySliderStyle = {
    "--settings-slider-progress": `${glassOpacityRatio * 100}%`,
    "--settings-slider-fill-offset": `${0.5 - glassOpacityRatio}rem`,
  } as CSSProperties;
  const appearanceContrastRatio =
    (settings.appearanceContrast - MIN_APPEARANCE_CONTRAST) /
    (MAX_APPEARANCE_CONTRAST - MIN_APPEARANCE_CONTRAST);
  const appearanceContrastSliderStyle = {
    "--settings-slider-progress": `${appearanceContrastRatio * 100}%`,
    "--settings-slider-fill-offset": `${0.5 - appearanceContrastRatio}rem`,
  } as CSSProperties;
  const panelAnimationDurationRatio =
    (settings.panelAnimationDurationMs - MIN_PANEL_ANIMATION_DURATION_MS) /
    (MAX_PANEL_ANIMATION_DURATION_MS - MIN_PANEL_ANIMATION_DURATION_MS);
  const panelAnimationDurationSliderStyle = {
    "--settings-slider-progress": `${panelAnimationDurationRatio * 100}%`,
    "--settings-slider-fill-offset": `${0.5 - panelAnimationDurationRatio}rem`,
  } as CSSProperties;

  return (
    <SettingsPageContainer>
      <SettingsSection {...subsection("appearance")} variant="plain" hideTitle>
        <div id={searchableSetting("theme").id}>
          <ThemeLibrary
            appearanceMode={appearanceMode}
            customThemes={customThemes}
            initialAppearance={resolvedTheme}
            refreshTheme={refreshTheme}
            isImportOpen={isImportThemeOpen}
            setAppearanceMode={setAppearanceMode}
            setTheme={setTheme}
            setThemeHalf={setThemeHalf}
            theme={theme}
            themeHalves={themeHalves}
            onImportOpenChange={setIsImportThemeOpen}
          />
        </div>
      </SettingsSection>

      <SettingsSection {...subsection("appearance-interface")}>
        <SettingsRow
          {...searchableSetting("setting-appearance-contrast")}
          description={gt`Adjust the contrast of colors and borders across the interface.`}
          resetAction={
            settings.appearanceContrast !== DEFAULT_UNIFIED_SETTINGS.appearanceContrast ? (
              <SettingResetButton
                ariaLabel={gt`Reset contrast to default`}
                onClick={() =>
                  updateSettings({
                    appearanceContrast: DEFAULT_UNIFIED_SETTINGS.appearanceContrast,
                  })
                }
              />
            ) : null
          }
          control={
            <div className="flex w-full items-center gap-3 sm:w-52">
              <output
                className="min-w-12 rounded-md bg-muted px-2 py-1 text-center font-mono text-xs font-medium tabular-nums text-foreground"
                htmlFor="appearance-contrast"
              >
                {settings.appearanceContrast}%
              </output>
              <input
                aria-label={gt`Contrast`}
                className="settings-slider min-w-0 flex-1"
                id="appearance-contrast"
                max={MAX_APPEARANCE_CONTRAST}
                min={MIN_APPEARANCE_CONTRAST}
                onChange={(event) => {
                  const appearanceContrast = Number(event.currentTarget.value);
                  if (
                    Number.isInteger(appearanceContrast) &&
                    appearanceContrast >= MIN_APPEARANCE_CONTRAST &&
                    appearanceContrast <= MAX_APPEARANCE_CONTRAST
                  ) {
                    updateSettings({ appearanceContrast });
                  }
                }}
                step={5}
                style={appearanceContrastSliderStyle}
                type="range"
                value={settings.appearanceContrast}
              />
            </div>
          }
        />

        <SettingsRow
          {...searchableSetting("setting-glass-opacity")}
          description={gt`Higher values make menus, dialogs, and the composer more solid.`}
          resetAction={
            settings.glassOpacity !== DEFAULT_UNIFIED_SETTINGS.glassOpacity ? (
              <SettingResetButton
                ariaLabel={gt`Reset glass opacity to default`}
                onClick={() =>
                  updateSettings({ glassOpacity: DEFAULT_UNIFIED_SETTINGS.glassOpacity })
                }
              />
            ) : null
          }
          control={
            <div className="flex w-full items-center gap-3 sm:w-52">
              <output
                className="min-w-12 rounded-md bg-muted px-2 py-1 text-center font-mono text-xs font-medium tabular-nums text-foreground"
                htmlFor="glass-opacity"
              >
                {settings.glassOpacity}%
              </output>
              <input
                aria-label={gt`Glass opacity`}
                className="settings-slider min-w-0 flex-1"
                id="glass-opacity"
                max={MAX_GLASS_OPACITY}
                min={MIN_GLASS_OPACITY}
                onChange={(event) => {
                  const glassOpacity = Number(event.currentTarget.value);
                  if (
                    Number.isInteger(glassOpacity) &&
                    glassOpacity >= MIN_GLASS_OPACITY &&
                    glassOpacity <= MAX_GLASS_OPACITY
                  ) {
                    updateSettings({ glassOpacity });
                  }
                }}
                step={5}
                style={glassOpacitySliderStyle}
                type="range"
                value={settings.glassOpacity}
              />
            </div>
          }
        />

        <SettingsRow
          {...searchableSetting("panel-animations")}
          description={gt`Set how fast panels open and close.`}
          control={
            <div className="grid w-full grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 sm:w-auto sm:grid-cols-[7rem_13rem] sm:gap-4">
              <PanelAnimationsPreview durationMs={settings.panelAnimationDurationMs} />
              <div className="flex w-full items-center gap-3">
                <output
                  className="min-w-16 rounded-md bg-muted px-2 py-1 text-center font-mono text-xs font-medium tabular-nums text-foreground"
                  htmlFor="panel-animation-duration"
                >
                  {settings.panelAnimationDurationMs} ms
                </output>
                <input
                  aria-label={gt`Panel animation duration`}
                  className="settings-slider min-w-0 flex-1"
                  id="panel-animation-duration"
                  max={MAX_PANEL_ANIMATION_DURATION_MS}
                  min={MIN_PANEL_ANIMATION_DURATION_MS}
                  onChange={(event) => {
                    const panelAnimationDurationMs = Number(event.currentTarget.value);
                    if (
                      Number.isInteger(panelAnimationDurationMs) &&
                      panelAnimationDurationMs >= MIN_PANEL_ANIMATION_DURATION_MS &&
                      panelAnimationDurationMs <= MAX_PANEL_ANIMATION_DURATION_MS
                    ) {
                      updateSettings({ panelAnimationDurationMs });
                    }
                  }}
                  step={25}
                  style={panelAnimationDurationSliderStyle}
                  type="range"
                  value={settings.panelAnimationDurationMs}
                />
              </div>
            </div>
          }
          resetAction={
            settings.panelAnimationDurationMs !==
            DEFAULT_UNIFIED_SETTINGS.panelAnimationDurationMs ? (
              <SettingResetButton
                ariaLabel={gt`Reset panel animations to default`}
                onClick={() =>
                  updateSettings({
                    panelAnimationDurationMs: DEFAULT_UNIFIED_SETTINGS.panelAnimationDurationMs,
                  })
                }
              />
            ) : null
          }
        />

        <SettingsRow
          {...searchableSetting("shared-panel-width")}
          description={gt`Use one right panel width in every thread. When off, each thread keeps its own width.`}
          resetAction={
            settings.sharedPanelWidth !== DEFAULT_UNIFIED_SETTINGS.sharedPanelWidth ? (
              <SettingResetButton
                ariaLabel={gt`Reset shared panel width to default`}
                onClick={() =>
                  updateSettings({ sharedPanelWidth: DEFAULT_UNIFIED_SETTINGS.sharedPanelWidth })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={settings.sharedPanelWidth}
              onCheckedChange={(checked) => updateSettings({ sharedPanelWidth: Boolean(checked) })}
              aria-label={gt`Use the same right panel width in every thread`}
            />
          }
        />
      </SettingsSection>

      <SettingsSection id="appearance-branding" title={gt`Sidebar & app icon`}>
        <SidebarArtworkRow />
        <AppIconRow />
        <SettingsRow
          {...searchableSetting("environment-identification")}
          description={environmentIdentificationDescription}
          resetAction={
            settings.environmentIdentificationMode !== DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE ? (
              <SettingResetButton
                ariaLabel={gt`Reset environment identification to default`}
                onClick={() =>
                  updateSettings({
                    environmentIdentificationMode: DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE,
                  })
                }
              />
            ) : null
          }
          control={
            <Select
              value={settings.environmentIdentificationMode}
              onValueChange={(value) => {
                const option = environmentIdentificationOptionList.find(
                  ([optionValue]) => optionValue === value,
                );
                if (option) updateSettings({ environmentIdentificationMode: option[0] });
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-full sm:w-40"
                aria-label={gt`Environment identification`}
              >
                <SelectValue>{environmentIdentificationLabel}</SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {environmentIdentificationOptionList.map(([value, label]) => (
                  <SelectItem hideIndicator key={value} value={value}>
                    {m(label)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
      </SettingsSection>

      <TypographySection />
    </SettingsPageContainer>
  );
}

/**
 * Sidebar artwork: a built-in scene, one of your own, or nothing. MT Code ships one release, so
 * artwork is a preference; custom pieces live in server settings to follow the account.
 */
function SidebarArtworkRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const custom = settings.customSidebarArtworks;
  const selection = settings.sidebarArtwork;

  const options = [
    { value: "night", label: gt`Night sky` },
    { value: "day", label: gt`Blueprint` },
    { value: "local-day-night", label: gt`Local day & night` },
    { value: "local-weather", label: gt`Local day, night & weather` },
    ...SKY_OPTIONS,
    { value: "none", label: gt`None` },
    ...custom.map((artwork) => ({ value: artwork.id, label: artwork.name })),
  ];

  const onPickFile = async (file: File) => {
    setAddError(null);
    if (file.size > MAX_CUSTOM_SIDEBAR_ARTWORK_BYTES * 0.7) {
      // base64 inflates by ~4/3, so the on-disk limit is hit before the file one.
      setAddError(gt`That image is too large. Pick one under about 350 KB.`);
      return;
    }
    const image = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    if (image === null || !image.startsWith("data:image/")) {
      setAddError(gt`That file could not be read as an image.`);
      return;
    }
    const id = `art_${Math.random().toString(36).slice(2, 10)}`;
    const name = file.name.replace(/\.[^.]+$/, "").slice(0, 60) || gt`Artwork`;
    updateSettings({
      customSidebarArtworks: [...custom, { id, name, image, createdAt: new Date().toISOString() }],
      sidebarArtwork: id,
    });
  };

  const removeArtwork = (id: string) => {
    updateSettings({
      customSidebarArtworks: custom.filter((artwork) => artwork.id !== id),
      ...(selection === id ? { sidebarArtwork: DEFAULT_SIDEBAR_ARTWORK_SELECTION } : {}),
    });
  };

  return (
    <SettingsRow
      {...searchableSetting("sidebar-artwork")}
      description={gt`Artwork behind the sidebar header. Your own artwork syncs to every client signed in here.`}
      resetAction={
        selection !== DEFAULT_SIDEBAR_ARTWORK_SELECTION ? (
          <SettingResetButton
            ariaLabel={gt`Reset sidebar artwork to default`}
            onClick={() => updateSettings({ sidebarArtwork: DEFAULT_SIDEBAR_ARTWORK_SELECTION })}
          />
        ) : null
      }
      control={
        <div className="flex w-full flex-col items-end gap-2">
          <Select
            value={selection}
            onValueChange={(value) => {
              if (typeof value === "string") updateSettings({ sidebarArtwork: value });
            }}
          >
            <SelectTrigger size="sm" className="w-full sm:w-60" aria-label={gt`Sidebar artwork`}>
              <SelectValue>
                {options.find((option) => option.value === selection)?.label ?? gt`None`}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {options.map((option) => (
                <SelectItem hideIndicator key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          {isLocalSky(selection) ? <LocalSkySettings /> : null}
          <div className="flex items-center gap-2">
            {custom.some((artwork) => artwork.id === selection) ? (
              <Button size="xs" variant="ghost" onClick={() => removeArtwork(selection ?? "")}>
                {gt`Remove`}
              </Button>
            ) : null}
            <Button size="xs" variant="outline" onClick={() => fileInputRef.current?.click()}>
              {gt`Add artwork`}
            </Button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void onPickFile(file);
            }}
          />
          {addError !== null ? <span className="text-2xs text-destructive">{addError}</span> : null}
        </div>
      }
    />
  );
}

/**
 * App icon: the built-in mark, a light or dark variant, or your own image.
 *
 * The installed bundle keeps its own icon — rewriting that would break the
 * code signature and take every macOS permission grant with it — so the pick
 * is applied to the running app's Dock tile (or window icon off macOS).
 */
function AppIconRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const custom = settings.customAppIcons;
  const selection = settings.appIcon;

  const options = [
    { value: "default", label: gt`T3 Code` },
    { value: "light", label: gt`Light (black mark)` },
    { value: "dark", label: gt`Dark (white mark)` },
    { value: "match-artwork", label: gt`Match sidebar artwork` },
    { value: "local-day-night", label: gt`Local day & night` },
    { value: "local-weather", label: gt`Local day, night & weather` },
    ...SKY_OPTIONS,
    ...custom.map((icon) => ({ value: icon.id, label: icon.name })),
  ];

  const onPickFile = async (file: File) => {
    setAddError(null);
    if (file.size > MAX_CUSTOM_APP_ICON_BYTES * 0.7) {
      setAddError(gt`That image is too large. Pick one under about 350 KB.`);
      return;
    }
    const image = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    // Electron's nativeImage reads PNG and JPEG only, so an SVG would save
    // fine here and then silently fail to draw.
    if (image === null || !/^data:image\/(png|jpeg|jpg)/.test(image)) {
      setAddError(gt`Use a square PNG or JPEG.`);
      return;
    }
    const id = `icon_${Math.random().toString(36).slice(2, 10)}`;
    const name = file.name.replace(/\.[^.]+$/, "").slice(0, 60) || gt`Icon`;
    updateSettings({
      customAppIcons: [...custom, { id, name, image, createdAt: new Date().toISOString() }],
      appIcon: id,
    });
  };

  const removeIcon = (id: string) => {
    updateSettings({
      customAppIcons: custom.filter((icon) => icon.id !== id),
      ...(selection === id ? { appIcon: DEFAULT_APP_ICON_SELECTION } : {}),
    });
  };

  return (
    <SettingsRow
      {...searchableSetting("app-icon")}
      description={gt`Icon this app wears in the Dock and window. Your own icons sync to every client signed in here.`}
      resetAction={
        selection !== DEFAULT_APP_ICON_SELECTION ? (
          <SettingResetButton
            ariaLabel={gt`Reset app icon to default`}
            onClick={() => updateSettings({ appIcon: DEFAULT_APP_ICON_SELECTION })}
          />
        ) : null
      }
      control={
        <div className="flex w-full flex-col items-end gap-2">
          <Select
            value={selection}
            onValueChange={(value) => {
              if (typeof value === "string") updateSettings({ appIcon: value });
            }}
          >
            <SelectTrigger size="sm" className="w-full sm:w-60" aria-label={gt`App icon`}>
              <SelectValue>
                {options.find((option) => option.value === selection)?.label ?? gt`T3 Code`}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {options.map((option) => (
                <SelectItem hideIndicator key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          {isLocalSky(selection) ? <LocalSkySettings /> : null}
          {selection === "match-artwork" ? (
            <p className="max-w-sm text-xs text-muted-foreground">
              {gt`Keeps the MT mark and follows your sidebar artwork, including local daylight and weather. Applies to the running desktop app.`}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            {custom.some((icon) => icon.id === selection) ? (
              <Button size="xs" variant="ghost" onClick={() => removeIcon(selection ?? "")}>
                {gt`Remove`}
              </Button>
            ) : null}
            <Button size="xs" variant="outline" onClick={() => fileInputRef.current?.click()}>
              {gt`Upload icon`}
            </Button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void onPickFile(file);
            }}
          />
          {addError !== null ? <span className="text-2xs text-destructive">{addError}</span> : null}
        </div>
      }
    />
  );
}
