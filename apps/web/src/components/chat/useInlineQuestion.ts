import { useLayoutEffect, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

export function useInlineQuestion(
  getViewport: () => HTMLElement | null | undefined,
  composerHeight: number,
  requestId: string | null,
) {
  const [slot, setElement] = useState<HTMLDivElement | null>(null);
  const [belowSlot, setBelowSlot] = useState<HTMLDivElement | null>(null);
  const [overlay, setOverlay] = useState<{ slot: HTMLDivElement; height: number } | null>(null);
  const setSlot = useStableCallback((element: HTMLDivElement | null) => {
    setElement(element);
    setBelowSlot(null);
    setOverlay(null);
  });
  const below = requestId !== null && slot !== null && belowSlot === slot;
  const expanded = below && overlay?.slot === slot;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the composer covers the bottom of the scrolling viewport
  useLayoutEffect(() => {
    const root = getViewport();
    if (!root || !slot) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.rootBounds) return;
        const hidden = entry.boundingClientRect.top >= entry.rootBounds.bottom;
        setBelowSlot(hidden ? slot : null);
        if (!hidden) setOverlay(null);
      },
      { root, rootMargin: `0px 0px -${composerHeight}px 0px`, threshold: [0, 0.00001] },
    );
    observer.observe(slot);
    return () => observer.disconnect();
  }, [getViewport, slot, composerHeight]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- only timeline scrolling minimizes the overlay
  useLayoutEffect(() => {
    const root = getViewport();
    if (!root || !expanded) return;
    const minimize = () => setOverlay(null);
    root.addEventListener("scroll", minimize);
    return () => root.removeEventListener("scroll", minimize);
  }, [expanded, getViewport]);

  return {
    slot,
    setSlot,
    below,
    expanded,
    placeholderHeight: expanded ? overlay.height : undefined,
    open: () => {
      if (below) setOverlay({ slot, height: slot.offsetHeight });
    },
  };
}
