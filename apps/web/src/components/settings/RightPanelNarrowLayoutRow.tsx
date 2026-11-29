import {
  DEFAULT_UNIFIED_SETTINGS,
  MAX_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT,
  MIN_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT,
  type RightPanelNarrowPosition,
} from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { type CSSProperties, useSyncExternalStore } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import {
  RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY,
  STACKED_RIGHT_PANEL_MIN_WIDTH_MEDIA_QUERY,
  STACKED_RIGHT_PANEL_MIN_WINDOW_WIDTH_PX,
  stackedRightPanelMediaQuery,
  windowAspectPercent,
} from "~/rightPanelLayout";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

const SLIDER_RANGE =
  MAX_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT - MIN_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT;

function subscribeToWindowSize(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function readWindowWidth(): number {
  return window.innerWidth;
}

function readWindowHeight(): number {
  return window.innerHeight;
}

function sliderRatio(percent: number): number {
  const clamped = Math.max(
    MIN_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT,
    Math.min(MAX_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT, percent),
  );
  return (clamped - MIN_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT) / SLIDER_RANGE;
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

/** Where the right panel opens in windows narrow for their height, and how narrow they have to be. */
export function RightPanelNarrowLayoutRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const windowWidth = useSyncExternalStore(subscribeToWindowSize, readWindowWidth);
  const windowHeight = useSyncExternalStore(subscribeToWindowSize, readWindowHeight);
  const position = settings.rightPanelNarrowPosition;
  const maxAspectPercent = settings.rightPanelNarrowMaxAspectPercent;
  // The same queries Chat uses, so this row never disagrees with the layout at the cut-off.
  const wideEnoughToStack = useMediaQuery(STACKED_RIGHT_PANEL_MIN_WIDTH_MEDIA_QUERY);
  const shapeStacks = useMediaQuery(stackedRightPanelMediaQuery(maxAspectPercent));
  const sheetWidth = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const windowPercent = windowAspectPercent(windowWidth, windowHeight);
  const thresholdRatio = sliderRatio(maxAspectPercent);
  const windowRatio = sliderRatio(windowPercent);
  const windowOnScale =
    windowPercent >= MIN_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT &&
    windowPercent <= MAX_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT;
  const customized =
    position !== DEFAULT_UNIFIED_SETTINGS.rightPanelNarrowPosition ||
    maxAspectPercent !== DEFAULT_UNIFIED_SETTINGS.rightPanelNarrowMaxAspectPercent;
  const windowSize = { width: windowWidth, height: windowHeight, percent: windowPercent };
  const options: readonly { value: RightPanelNarrowPosition; label: string }[] = [
    { value: "top", label: gt("Top (default)", { $context: "side panel position" }) },
    { value: "bottom", label: gt("Bottom", { $context: "side panel position" }) },
    { value: "right", label: gt("Keep on right", { $context: "side panel position" }) },
  ];
  const describePlacement = (): string => {
    if (!wideEnoughToStack) {
      return gt(
        "This window is {width} × {height} px, under {minWidth} px wide, so the side panel slides over the chat now.",
        { ...windowSize, minWidth: STACKED_RIGHT_PANEL_MIN_WINDOW_WIDTH_PX },
      );
    }
    if (position === "right") {
      return sheetWidth
        ? gt(
            "The side panel never stacks. This window is {width} × {height} px, so it slides over the chat now.",
            windowSize,
          )
        : gt("The side panel never stacks, so it is beside the chat now.");
    }
    if (shapeStacks) {
      return position === "top"
        ? gt(
            "This window is {width} × {height} px, {percent}% as wide as it is tall, so the side panel is on top now.",
            windowSize,
          )
        : gt(
            "This window is {width} × {height} px, {percent}% as wide as it is tall, so the side panel is at the bottom now.",
            windowSize,
          );
    }
    return sheetWidth
      ? gt(
          "This window is {width} × {height} px, {percent}% as wide as it is tall, so the side panel slides over the chat now.",
          windowSize,
        )
      : gt(
          "This window is {width} × {height} px, {percent}% as wide as it is tall, so the side panel is beside the chat now.",
          windowSize,
        );
  };

  return (
    <SettingsRow
      {...searchableSetting("right-panel-narrow-layout")}
      description={gt(
        "Where the browser, files and other side panel tabs open when the window is tall and narrow, such as on a vertical monitor. Top and bottom span the whole window and push the thread list and chat out of the way.",
      )}
      resetAction={
        customized ? (
          <SettingResetButton
            ariaLabel={gt("Reset side panel in tall windows to default")}
            onClick={() =>
              updateSettings({
                rightPanelNarrowPosition: DEFAULT_UNIFIED_SETTINGS.rightPanelNarrowPosition,
                rightPanelNarrowMaxAspectPercent:
                  DEFAULT_UNIFIED_SETTINGS.rightPanelNarrowMaxAspectPercent,
              })
            }
          />
        ) : null
      }
    >
      <div className="flex flex-col gap-4 pt-3 pb-2">
        <div
          role="radiogroup"
          aria-label={gt("Side panel position in tall windows")}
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
            htmlFor="right-panel-narrow-max-aspect"
            className="text-sm font-medium text-foreground"
          >
            {gt("Switch when the window is {percent}% as wide as it is tall, or narrower", {
              percent: maxAspectPercent,
            })}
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
              id="right-panel-narrow-max-aspect"
              type="range"
              className="settings-slider relative w-full"
              min={MIN_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT}
              max={MAX_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT}
              step={5}
              value={maxAspectPercent}
              disabled={position === "right"}
              aria-valuetext={gt("{percent}% as wide as tall", { percent: maxAspectPercent })}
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
                  next >= MIN_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT &&
                  next <= MAX_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT
                ) {
                  updateSettings({ rightPanelNarrowMaxAspectPercent: next });
                }
              }}
            />
          </div>
          <div className="relative flex justify-between text-2xs text-muted-foreground tabular-nums">
            <span>
              {gt("{percent}% · tall", { percent: MIN_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT })}
            </span>
            <span className="absolute left-1/2 -translate-x-1/2">{gt("100% · square")}</span>
            <span>
              {gt("{percent}% · wide", { percent: MAX_RIGHT_PANEL_NARROW_MAX_ASPECT_PERCENT })}
            </span>
          </div>
          <p className="text-xs text-muted-foreground" data-right-panel-narrow-status>
            {describePlacement()}
          </p>
        </div>
      </div>
    </SettingsRow>
  );
}
