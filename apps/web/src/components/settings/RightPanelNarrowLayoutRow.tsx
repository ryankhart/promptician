import {
  DEFAULT_UNIFIED_SETTINGS,
  MAX_RIGHT_PANEL_NARROW_MAX_WIDTH_PX,
  MIN_RIGHT_PANEL_NARROW_MAX_WIDTH_PX,
  type RightPanelNarrowPosition,
} from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { type CSSProperties, useSyncExternalStore } from "react";

import { cn } from "~/lib/utils";
import { resolveStackedRightPanelPosition } from "~/rightPanelLayout";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

const SLIDER_RANGE = MAX_RIGHT_PANEL_NARROW_MAX_WIDTH_PX - MIN_RIGHT_PANEL_NARROW_MAX_WIDTH_PX;

function subscribeToWindowWidth(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function readWindowWidth(): number {
  return window.innerWidth;
}

function sliderRatio(widthPx: number): number {
  const clamped = Math.max(
    MIN_RIGHT_PANEL_NARROW_MAX_WIDTH_PX,
    Math.min(MAX_RIGHT_PANEL_NARROW_MAX_WIDTH_PX, widthPx),
  );
  return (clamped - MIN_RIGHT_PANEL_NARROW_MAX_WIDTH_PX) / SLIDER_RANGE;
}

function LayoutThumbnail(props: { readonly position: RightPanelNarrowPosition }) {
  const panel = <span className="rounded-xs bg-primary/80" />;
  const sidebarAndChat = (
    <span className="flex min-h-0 flex-1 gap-0.75">
      <span className="w-[28%] rounded-xs bg-muted-foreground/25" />
      <span className="flex-1 rounded-xs border border-border bg-background" />
    </span>
  );
  if (props.position === "right") {
    return (
      <span className="flex h-full gap-0.75">
        <span className="w-[22%] rounded-xs bg-muted-foreground/25" />
        <span className="flex-1 rounded-xs border border-border bg-background" />
        <span className="w-[30%] rounded-xs bg-primary/80" />
      </span>
    );
  }
  return (
    <span className="flex h-full flex-col gap-0.75 [&>span:not(.flex-1)]:h-[32%]">
      {props.position === "top" ? panel : null}
      {sidebarAndChat}
      {props.position === "bottom" ? panel : null}
    </span>
  );
}

/** Where the right panel opens in narrow windows, and how narrow a window has to be. */
export function RightPanelNarrowLayoutRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const windowWidth = useSyncExternalStore(subscribeToWindowWidth, readWindowWidth);
  const position = settings.rightPanelNarrowPosition;
  const maxWidthPx = settings.rightPanelNarrowMaxWidthPx;
  const stackedNow = resolveStackedRightPanelPosition({ windowWidth, position, maxWidthPx });
  const thresholdRatio = sliderRatio(maxWidthPx);
  const windowRatio = sliderRatio(windowWidth);
  const windowOnScale =
    windowWidth >= MIN_RIGHT_PANEL_NARROW_MAX_WIDTH_PX &&
    windowWidth <= MAX_RIGHT_PANEL_NARROW_MAX_WIDTH_PX;
  const customized =
    position !== DEFAULT_UNIFIED_SETTINGS.rightPanelNarrowPosition ||
    maxWidthPx !== DEFAULT_UNIFIED_SETTINGS.rightPanelNarrowMaxWidthPx;
  const options: readonly { value: RightPanelNarrowPosition; label: string }[] = [
    { value: "top", label: gt("Top (default)", { $context: "side panel position" }) },
    { value: "bottom", label: gt("Bottom", { $context: "side panel position" }) },
    { value: "right", label: gt("Keep on right", { $context: "side panel position" }) },
  ];
  const status =
    position === "right"
      ? gt("The side panel always stays beside the chat.")
      : stackedNow === "top"
        ? gt("This window is {width} px wide, so the side panel is on top now.", {
            width: windowWidth,
          })
        : stackedNow === "bottom"
          ? gt("This window is {width} px wide, so the side panel is at the bottom now.", {
              width: windowWidth,
            })
          : gt("This window is {width} px wide, so the side panel is beside the chat now.", {
              width: windowWidth,
            });

  return (
    <SettingsRow
      {...searchableSetting("right-panel-narrow-layout")}
      description={gt(
        "Where the browser, files and other side panel tabs open when the window is narrow, such as on a vertical monitor. Top and bottom span the whole window and push the thread list and chat out of the way.",
      )}
      resetAction={
        customized ? (
          <SettingResetButton
            ariaLabel={gt("Reset side panel in narrow windows to default")}
            onClick={() =>
              updateSettings({
                rightPanelNarrowPosition: DEFAULT_UNIFIED_SETTINGS.rightPanelNarrowPosition,
                rightPanelNarrowMaxWidthPx: DEFAULT_UNIFIED_SETTINGS.rightPanelNarrowMaxWidthPx,
              })
            }
          />
        ) : null
      }
    >
      <div className="flex flex-col gap-4 pt-3 pb-2">
        <div
          role="radiogroup"
          aria-label={gt("Side panel position in narrow windows")}
          className="flex flex-wrap gap-3"
        >
          {options.map((option) => {
            const selected = option.value === position;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                data-right-panel-narrow-position={option.value}
                className="group flex w-24 flex-col items-center gap-1.5 rounded-lg text-xs text-foreground outline-none"
                onClick={() => updateSettings({ rightPanelNarrowPosition: option.value })}
              >
                <span
                  className={cn(
                    "block h-24 w-full rounded-lg border-2 bg-card p-1.5 transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-inset",
                    selected ? "border-primary" : "border-border group-hover:border-ring/60",
                  )}
                >
                  <LayoutThumbnail position={option.value} />
                </span>
                <span className={cn(selected ? "font-medium" : "text-muted-foreground")}>
                  {option.label}
                </span>
              </button>
            );
          })}
        </div>
        <div className={cn("flex flex-col gap-1", position === "right" && "opacity-50")}>
          <label
            htmlFor="right-panel-narrow-max-width"
            className="text-sm font-medium text-foreground"
          >
            {gt("Switch when the window is {width} px wide or narrower", { width: maxWidthPx })}
          </label>
          <div className="relative pt-4">
            {windowOnScale ? (
              <span
                aria-hidden
                className="pointer-events-none absolute top-0 flex -translate-x-1/2 flex-col items-center"
                style={{ left: `calc(${windowRatio * 100}% + ${(0.5 - windowRatio) * 1}rem)` }}
              >
                <span className="whitespace-nowrap text-3xs leading-none text-warning">
                  {gt("This window")}
                </span>
                <span className="mt-0.5 h-5 w-0.5 rounded-full bg-warning" />
              </span>
            ) : null}
            <input
              id="right-panel-narrow-max-width"
              type="range"
              className="settings-slider relative w-full"
              min={MIN_RIGHT_PANEL_NARROW_MAX_WIDTH_PX}
              max={MAX_RIGHT_PANEL_NARROW_MAX_WIDTH_PX}
              step={10}
              value={maxWidthPx}
              disabled={position === "right"}
              aria-valuetext={gt("{width} px", { width: maxWidthPx })}
              style={
                {
                  "--settings-slider-progress": `${thresholdRatio * 100}%`,
                  "--settings-slider-fill-offset": `${0.5 - thresholdRatio}rem`,
                } as CSSProperties
              }
              onChange={(event) => {
                const next = Number(event.currentTarget.value);
                if (
                  Number.isInteger(next) &&
                  next >= MIN_RIGHT_PANEL_NARROW_MAX_WIDTH_PX &&
                  next <= MAX_RIGHT_PANEL_NARROW_MAX_WIDTH_PX
                ) {
                  updateSettings({ rightPanelNarrowMaxWidthPx: next });
                }
              }}
            />
          </div>
          <div className="flex justify-between text-2xs text-muted-foreground tabular-nums">
            <span>{gt("{width} px", { width: MIN_RIGHT_PANEL_NARROW_MAX_WIDTH_PX })}</span>
            <span>{gt("{width} px", { width: MAX_RIGHT_PANEL_NARROW_MAX_WIDTH_PX })}</span>
          </div>
          <p className="text-xs text-muted-foreground" data-right-panel-narrow-status>
            {status}
          </p>
        </div>
      </div>
    </SettingsRow>
  );
}
