import type { RightPanelNarrowPosition } from "@t3tools/contracts/settings";

import { useClientSettings } from "./hooks/useSettings";
import { useMediaQuery } from "./hooks/useMediaQuery";

export const RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY = "(max-width: 980px)";

export type ThreadPanelPresentation = "inline" | "popover";

/** A right panel stacked above or below the sidebar and chat, spanning the window's width. */
export type StackedRightPanelPosition = Exclude<RightPanelNarrowPosition, "right">;

/** Below this the sidebar is a slide-over sheet, so the right panel stays one too. */
export const STACKED_RIGHT_PANEL_MIN_WINDOW_WIDTH_PX = 768;
export const STACKED_RIGHT_PANEL_MIN_WIDTH_MEDIA_QUERY = `(min-width: ${STACKED_RIGHT_PANEL_MIN_WINDOW_WIDTH_PX}px)`;

/**
 * Matches windows at least 768 px wide whose width is at most `maxAspectPercent`% of their height.
 * Every caller decides with this query so they agree on fractional sizes from display scaling.
 */
export function stackedRightPanelMediaQuery(maxAspectPercent: number): string {
  return `${STACKED_RIGHT_PANEL_MIN_WIDTH_MEDIA_QUERY} and (max-aspect-ratio: ${maxAspectPercent}/100)`;
}

/** The window's width as a percent of its height, rounded up, for display; the media query decides stacking. */
export function windowAspectPercent(width: number, height: number): number {
  return height > 0 ? Math.ceil((width * 100) / height) : Number.POSITIVE_INFINITY;
}

/** Where the right panel stacks in this window, or null while it sits beside the chat. */
export function useStackedRightPanelPosition(): StackedRightPanelPosition | null {
  const position = useClientSettings((settings) => settings.rightPanelNarrowPosition);
  const maxAspectPercent = useClientSettings(
    (settings) => settings.rightPanelNarrowMaxAspectPercent,
  );
  const narrow = useMediaQuery(stackedRightPanelMediaQuery(maxAspectPercent));
  return narrow && position !== "right" ? position : null;
}
