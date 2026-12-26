import { useRef, useState } from "react";
import { EXTERNAL_TERMINALS, ExternalTerminalId } from "@t3tools/contracts/externalTerminal";
import { useGT } from "gt-react";
import { useClientSettings, useClientSettingsHydrated } from "~/hooks/useSettings";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SettingsRow, SettingsSection, SettingResetButton } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useUpdateScopedSettings } from "./useScopedSettings";

export function ExternalTerminalSetting() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const terminal = useClientSettings((settings) => settings.externalTerminal);
  const hydrated = useClientSettingsHydrated();
  const updateSettings = useUpdateScopedSettings();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);
  const bridge = typeof window === "undefined" ? undefined : window.desktopBridge;
  if (!bridge?.openTerminal) return null;
  const platform = bridge.getClientPlatform?.() ?? "";
  const options = EXTERNAL_TERMINALS.filter(({ platforms }) => platforms.includes(platform));
  const selectTerminal = async (selected: ExternalTerminalId) => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      await bridge.requestTerminalPermission?.(selected);
      updateSettings({ externalTerminal: selected });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : gt`Could not prepare the terminal. Select it again to retry.`,
      );
    }
    pendingRef.current = false;
    setPending(false);
  };
  return (
    <SettingsSection id="terminal" title={gt`Terminal`}>
      <SettingsRow
        {...searchableSetting("external-terminal")}
        description={gt`Open the project or worktree directory from the Open menu. Remote environments connect over SSH using this machine’s SSH configuration.`}
        resetAction={
          terminal !== "system" ? (
            <SettingResetButton
              ariaLabel={gt`Reset terminal app to default`}
              disabled={!hydrated || pending}
              onClick={() => void selectTerminal("system")}
            />
          ) : null
        }
        control={
          <Select
            value={terminal}
            disabled={!hydrated || pending}
            onValueChange={(value) => {
              const selected = ExternalTerminalId.literals.find((id) => id === value);
              if (selected) void selectTerminal(selected);
            }}
          >
            <SelectTrigger size="sm" className="w-full sm:w-44" aria-label={gt`Terminal app`}>
              <SelectValue>
                {EXTERNAL_TERMINALS.find(({ id }) => id === terminal)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {options.map(({ id, label }) => (
                <SelectItem hideIndicator key={id} value={id}>
                  {label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      >
        {pending && (
          <p role="status" className="pb-2 text-xs text-muted-foreground">
            {gt`Preparing terminal… Respond to any macOS permission prompt.`}
          </p>
        )}
        {error && (
          <p role="alert" className="pb-2 text-xs text-destructive">
            {error}
          </p>
        )}
      </SettingsRow>
    </SettingsSection>
  );
}
