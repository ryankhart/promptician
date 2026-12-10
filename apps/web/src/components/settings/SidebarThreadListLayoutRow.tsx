import { DEFAULT_CLIENT_SETTINGS, type SidebarThreadListLayout } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { Switch } from "../ui/switch";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

const pin = "bg-primary/70";
const row = "bg-muted-foreground/30";

function Rows({ count, className }: { count: number; className?: string }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className={cn("h-1.5 shrink-0 rounded-xs", className ?? row)} />
      ))}
    </>
  );
}

function Box({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "flex min-h-0 flex-col gap-0.5 overflow-hidden rounded-xs border border-border p-0.5",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A sketch of each layout, drawn as a narrow thread list. */
function LayoutSketch({ layout }: { layout: SidebarThreadListLayout }) {
  switch (layout) {
    case "list":
      return (
        <span className="flex h-full flex-col gap-0.5">
          <Rows count={6} className={pin} />
          <Rows count={5} />
        </span>
      );
    case "clear":
      return (
        <span className="flex h-full flex-col gap-0.5">
          <span className="flex flex-col gap-0.5 rounded-xs border-l-2 border-primary bg-primary/10 p-0.5">
            <Rows count={3} className={pin} />
          </span>
          <span className="mt-0.5 h-px shrink-0 bg-foreground/50" />
          <Rows count={6} />
        </span>
      );
    case "boxes":
      return (
        <span className="flex h-full flex-col gap-0.5">
          <Box className="h-[32%]">
            <Rows count={4} className={pin} />
          </Box>
          <Box className="flex-1">
            <Rows count={6} />
          </Box>
          <Box className="h-[22%]">
            <Rows count={2} />
          </Box>
        </span>
      );
    case "tabs":
      return (
        <span className="flex h-full flex-col gap-0.5">
          <span className="flex shrink-0 gap-0.5">
            <span className="h-2 flex-1 rounded-xs bg-muted-foreground/30" />
            <span className="h-2 flex-1 rounded-xs bg-primary/70" />
            <span className="h-2 flex-1 rounded-xs bg-muted-foreground/30" />
          </span>
          <Rows count={8} />
        </span>
      );
    case "chips":
      return (
        <span className="flex h-full flex-col gap-0.5">
          <span className="flex shrink-0 flex-wrap gap-0.5">
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} className={cn("h-1.5 w-[30%] rounded-full", pin)} />
            ))}
          </span>
          <Rows count={8} />
        </span>
      );
    case "drawer":
      return (
        <span className="relative flex h-full flex-col gap-0.5">
          <Rows count={11} />
          <span className="absolute inset-y-0 left-0 flex w-[62%] flex-col gap-0.5 rounded-xs border border-primary/60 bg-card p-0.5 shadow-md">
            <Rows count={9} className={pin} />
          </span>
        </span>
      );
  }
}

/** Where pinned threads and the Working, Snoozed and Settled shelves go in the thread list. */
export function SidebarThreadListLayoutRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const layout = useClientSettings((settings) => settings.sidebarThreadListLayout);
  const clearPinnedLimit = useClientSettings((settings) => settings.sidebarClearPinnedLimit);
  const boxesShowPinned = useClientSettings((settings) => settings.sidebarBoxesShowPinned);
  const boxesShowTray = useClientSettings((settings) => settings.sidebarBoxesShowTray);
  const chipLines = useClientSettings((settings) => settings.sidebarChipLines);
  const options: ReadonlyArray<{ value: SidebarThreadListLayout; label: string; hint: string }> = [
    {
      value: "list",
      label: gt({ context: "thread list layout" })`One list (default)`,
      hint: gt`Pinned threads on top of one list, then the rest, with the shelves at the bottom.`,
    },
    {
      value: "clear",
      label: gt({ context: "thread list layout" })`Clearer list`,
      hint: gt`Pinned threads in a tinted band you can fold, showing a few before Show more, and a Threads header that stays at the top while you scroll.`,
    },
    {
      value: "boxes",
      label: gt({ context: "thread list layout" })`Stacked boxes`,
      hint: gt`Pinned, Threads and the shelves each scroll in their own box. Drag the lines between boxes to resize them; double-click a line to reset it.`,
    },
    {
      value: "tabs",
      label: gt({ context: "thread list layout" })`Tabs`,
      hint: gt`Tabs above the list switch between Pinned, Threads and Shelves (Working, Snoozed and Settled).`,
    },
    {
      value: "chips",
      label: gt({ context: "thread list layout" })`Pinned chips`,
      hint: gt`Pinned threads shrink to small chips under the search box, a few lines tall at most. Hover a chip for its full title.`,
    },
    {
      value: "drawer",
      label: gt({ context: "thread list layout" })`Pinned drawer`,
      hint: gt`Pinned threads leave the list and open from a pin button in the top-left corner, where the sidebar toggle was. Its badge counts pinned threads that need you.`,
    },
  ];
  const selected = options.find((option) => option.value === layout) ?? options[0]!;
  const customized =
    layout !== DEFAULT_CLIENT_SETTINGS.sidebarThreadListLayout ||
    clearPinnedLimit !== DEFAULT_CLIENT_SETTINGS.sidebarClearPinnedLimit ||
    boxesShowPinned !== DEFAULT_CLIENT_SETTINGS.sidebarBoxesShowPinned ||
    boxesShowTray !== DEFAULT_CLIENT_SETTINGS.sidebarBoxesShowTray ||
    chipLines !== DEFAULT_CLIENT_SETTINGS.sidebarChipLines;
  const stepper = (props: {
    label: string;
    value: number;
    min: number;
    max: number;
    format: (value: number) => string;
    onChange: (value: number) => void;
  }) => (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-foreground">{props.label}</span>
      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          aria-label={gt`Fewer`}
          disabled={props.value <= props.min}
          onClick={() => props.onChange(props.value - 1)}
          className="size-7 rounded-md border border-border text-foreground hover:bg-accent disabled:opacity-40"
        >
          −
        </button>
        <span className="min-w-12 text-center tabular-nums">{props.format(props.value)}</span>
        <button
          type="button"
          aria-label={gt`More`}
          disabled={props.value >= props.max}
          onClick={() => props.onChange(props.value + 1)}
          className="size-7 rounded-md border border-border text-foreground hover:bg-accent disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );

  return (
    <SettingsRow
      {...searchableSetting("sidebar-thread-list-layout")}
      devicePreference
      description={gt`Where pinned threads and the Working, Snoozed and Settled shelves go in the thread list. Saved on this device; switching only changes the view, never your pins or their order.`}
      resetAction={
        customized ? (
          <SettingResetButton
            ariaLabel={gt`Reset thread list layout to default`}
            onClick={() =>
              void updateClientSettings({
                sidebarThreadListLayout: DEFAULT_CLIENT_SETTINGS.sidebarThreadListLayout,
                sidebarClearPinnedLimit: DEFAULT_CLIENT_SETTINGS.sidebarClearPinnedLimit,
                sidebarBoxesShowPinned: DEFAULT_CLIENT_SETTINGS.sidebarBoxesShowPinned,
                sidebarBoxesShowTray: DEFAULT_CLIENT_SETTINGS.sidebarBoxesShowTray,
                sidebarChipLines: DEFAULT_CLIENT_SETTINGS.sidebarChipLines,
              })
            }
          />
        ) : null
      }
    >
      <div className="flex flex-col gap-3 pt-3 pb-2">
        <div
          role="radiogroup"
          aria-label={gt`Thread list layout`}
          className="grid grid-cols-3 gap-3 sm:grid-cols-6"
        >
          {options.map((option) => {
            const isSelected = option.value === layout;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                data-thread-list-layout={option.value}
                className="group flex min-w-0 flex-col items-center gap-1.5 rounded-lg text-xs text-foreground outline-none"
                onClick={() => void updateClientSettings({ sidebarThreadListLayout: option.value })}
              >
                <span
                  className={cn(
                    "block h-24 w-full max-w-20 rounded-lg border-2 bg-card p-1.5 transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-inset",
                    isSelected ? "border-primary" : "border-border group-hover:border-ring/60",
                  )}
                >
                  <LayoutSketch layout={option.value} />
                </span>
                <span
                  className={cn(
                    "text-center leading-tight",
                    isSelected ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {option.label}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground" data-thread-list-layout-hint>
          {selected.hint}
        </p>
        {layout === "clear"
          ? stepper({
              label: gt`Pinned threads shown before Show more`,
              value: clearPinnedLimit,
              min: 0,
              max: 50,
              format: (value) => (value === 0 ? gt`All` : String(value)),
              onChange: (value) => void updateClientSettings({ sidebarClearPinnedLimit: value }),
            })
          : null}
        {layout === "chips"
          ? stepper({
              label: gt`Chip strip height`,
              value: chipLines,
              min: 1,
              max: 6,
              format: (value) => (value === 1 ? gt`1 line` : gt`${{ count: value }} lines`),
              onChange: (value) => void updateClientSettings({ sidebarChipLines: value }),
            })
          : null}
        {layout === "boxes" ? (
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-center gap-2">
              <span className="text-foreground">{gt`Pinned box`}</span>
              <Switch
                className="ml-auto"
                checked={boxesShowPinned}
                aria-label={gt`Show the pinned box`}
                onCheckedChange={(checked) =>
                  void updateClientSettings({ sidebarBoxesShowPinned: Boolean(checked) })
                }
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-foreground">{gt`Working, Snoozed and Settled box`}</span>
              <Switch
                className="ml-auto"
                checked={boxesShowTray}
                aria-label={gt`Show the Working, Snoozed and Settled box`}
                onCheckedChange={(checked) =>
                  void updateClientSettings({ sidebarBoxesShowTray: Boolean(checked) })
                }
              />
            </label>
          </div>
        ) : null}
      </div>
    </SettingsRow>
  );
}
