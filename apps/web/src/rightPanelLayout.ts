import type { RightPanelNarrowPosition } from "@t3tools/contracts/settings";

import { useClientSettings } from "./hooks/useSettings";
import { useMediaQuery } from "./hooks/useMediaQuery";

export const RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY = "(max-width: 980px)";

export type ThreadPanelPresentation = "inline" | "popover";

/** A right panel stacked above or below the sidebar and chat, spanning the window's width. */
export type StackedRightPanelPosition = Exclude<RightPanelNarrowPosition, "right">;

/** Below this the sidebar is a slide-over sheet, so the right panel stays one too. */
const STACKED_RIGHT_PANEL_MIN_WINDOW_WIDTH_PX = 768;

export function stackedRightPanelMediaQuery(maxWidthPx: number): string {
  return `(min-width: ${STACKED_RIGHT_PANEL_MIN_WINDOW_WIDTH_PX}px) and (max-width: ${maxWidthPx}px)`;
}

export function resolveStackedRightPanelPosition(input: {
  readonly windowWidth: number;
  readonly position: RightPanelNarrowPosition;
  readonly maxWidthPx: number;
}): StackedRightPanelPosition | null {
  if (input.position === "right") return null;
  if (input.windowWidth < STACKED_RIGHT_PANEL_MIN_WINDOW_WIDTH_PX) return null;
  return input.windowWidth <= input.maxWidthPx ? input.position : null;
}

/** Where the right panel stacks in this window, or null while it sits beside the chat. */
export function useStackedRightPanelPosition(): StackedRightPanelPosition | null {
  const position = useClientSettings((settings) => settings.rightPanelNarrowPosition);
  const maxWidthPx = useClientSettings((settings) => settings.rightPanelNarrowMaxWidthPx);
  const narrow = useMediaQuery(stackedRightPanelMediaQuery(maxWidthPx));
  return narrow && position !== "right" ? position : null;
}
