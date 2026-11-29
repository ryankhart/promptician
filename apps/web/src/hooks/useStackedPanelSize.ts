import * as Schema from "effect/Schema";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";

import type { StackedRightPanelPosition } from "../rightPanelLayout";
import { getLocalStorageItem, setLocalStorageItem } from "./useLocalStorage";
import { type ResizableWidthHandlers } from "./useResizableWidth";
import { useResizeDrag } from "./useResizeDrag";

const STACKED_PANEL_HEIGHT_STORAGE_KEY = "t3code:stacked-panel-height";
const STACKED_PANEL_MIN_HEIGHT = 160;
/** Keeps the sidebar and chat below or above the panel usable. */
const STACKED_PANEL_MIN_REMAINING_HEIGHT = 240;
const STACKED_PANEL_DEFAULT_HEIGHT_FRACTION = 0.45;

/** The app shell offsets the sidebar and chat by these, so the stacked panel never covers them. */
export const STACKED_PANEL_TOP_PROPERTY = "--stacked-panel-top";
export const STACKED_PANEL_BOTTOM_PROPERTY = "--stacked-panel-bottom";

function subscribeToViewportHeight(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function readViewportHeight(): number {
  return window.innerHeight;
}

function readStoredHeight(): number | null {
  try {
    return getLocalStorageItem(STACKED_PANEL_HEIGHT_STORAGE_KEY, Schema.Finite);
  } catch (error) {
    console.error("Could not read persisted stacked panel height.", error);
    return null;
  }
}

function propertyFor(position: StackedRightPanelPosition): string {
  return position === "top" ? STACKED_PANEL_TOP_PROPERTY : STACKED_PANEL_BOTTOM_PROPERTY;
}

/**
 * The height of a right panel stacked above or below the app, shared by every thread. The height
 * lives in a property on the document root, which the panel and the app shell both read, so a drag
 * moves the sidebar and chat every frame without re-rendering them.
 */
export function useStackedPanelSize(options: {
  readonly position: StackedRightPanelPosition | null;
  readonly open: boolean;
  readonly maximized: boolean;
}): { readonly height: number; readonly handlers: ResizableWidthHandlers } {
  const { position, open, maximized } = options;
  const viewportHeight = useSyncExternalStore(subscribeToViewportHeight, readViewportHeight);
  const maxHeight = Math.max(
    STACKED_PANEL_MIN_HEIGHT,
    viewportHeight - STACKED_PANEL_MIN_REMAINING_HEIGHT,
  );
  const [storedHeight, setStoredHeight] = useState(readStoredHeight);
  const preferredHeight =
    storedHeight ?? Math.round(viewportHeight * STACKED_PANEL_DEFAULT_HEIGHT_FRACTION);
  const height = Math.max(STACKED_PANEL_MIN_HEIGHT, Math.min(maxHeight, preferredHeight));
  const offset = position !== null && open && !maximized ? height : 0;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the panel's height to the document root, which the app shell outside this tree reads
  useLayoutEffect(() => {
    if (position === null) return;
    const root = document.documentElement;
    const property = propertyFor(position);
    root.style.setProperty(property, `${offset}px`);
    return () => {
      root.style.removeProperty(property);
    };
  }, [position, offset]);

  const drag = useResizeDrag<HTMLElement>(() => {
    if (position === null) return null;
    const root = document.documentElement;
    const property = propertyFor(position);
    const startHeight = height;
    return {
      width: startHeight,
      // The handle sits on the edge facing the chat.
      edge: position === "top" ? "bottom" : "top",
      bounds: { min: STACKED_PANEL_MIN_HEIGHT, max: maxHeight },
      resize(nextHeight) {
        root.style.setProperty(property, `${nextHeight}px`);
        return nextHeight;
      },
      finish(finalHeight, moved) {
        if (!moved) {
          root.style.setProperty(property, `${startHeight}px`);
          return;
        }
        setStoredHeight(finalHeight);
        try {
          setLocalStorageItem(STACKED_PANEL_HEIGHT_STORAGE_KEY, finalHeight, Schema.Finite);
        } catch (error) {
          console.error("Could not persist stacked panel height.", error);
        }
      },
      cleanup(committed) {
        if (!committed) root.style.setProperty(property, `${startHeight}px`);
      },
    };
  });

  // A render mid-drag republishes the committed height, so re-apply the live pointer position.
  const { refresh } = drag;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reapplies the live drag pointer position to the document root before paint
  useLayoutEffect(
    () => refresh({ min: STACKED_PANEL_MIN_HEIGHT, max: maxHeight }),
    [refresh, maxHeight],
  );

  return {
    height,
    handlers: {
      ref: drag.ref,
      onPointerDown: drag.onPointerDown,
      onPointerMove: drag.onPointerMove,
      onPointerUp: drag.onPointerUp,
      onPointerCancel: drag.onPointerCancel,
      onLostPointerCapture: drag.onLostPointerCapture,
    },
  };
}
