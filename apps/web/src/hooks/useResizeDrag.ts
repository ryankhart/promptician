import { type PointerEvent, useState } from "react";
import { isPressMove } from "~/lib/pressPointer";

export interface ResizeBounds {
  readonly min: number;
  readonly max: number;
}

/** The panel edge the handle sits on; "top" and "bottom" resize a height from vertical drags. */
export type ResizeEdge = "left" | "right" | "top" | "bottom";

interface ResizeSession {
  width: number;
  edge: ResizeEdge;
  /** The first `resize` argument is clamped; the second retains pointer intent. */
  bounds: ResizeBounds;
  resize: (width: number, rawWidth: number) => number;
  /** Asked after the last pointer position is applied; without it an interrupted drag commits. */
  cancelOnInterrupt?: () => boolean;
  finish: (width: number, moved: boolean) => void;
  cleanup?: (committed: boolean) => void;
}

function clampToBounds(width: number, bounds: ResizeBounds): number {
  return Math.max(bounds.min, Math.min(bounds.max, width));
}

interface ActiveDrag<T extends HTMLElement> {
  session: ResizeSession;
  target: T;
  pointerId: number;
  pointerType: string;
  startX: number;
  pendingX: number;
  width: number;
  moved: boolean;
  frame: number | null;
}

function isVerticalEdge(edge: ResizeEdge): boolean {
  return edge === "top" || edge === "bottom";
}

function pointerPosition(event: PointerEvent, edge: ResizeEdge): number {
  return isVerticalEdge(edge) ? event.clientY : event.clientX;
}

function createResizeDrag<T extends HTMLElement>() {
  let drag: ActiveDrag<T> | null = null;

  const flush = () => {
    const active = drag;
    if (!active) return;
    const { edge } = active.session;
    const delta = (active.pendingX - active.startX) * (edge === "left" || edge === "top" ? -1 : 1);
    if (Math.abs(delta) > 2) active.moved = true;
    const rawWidth = active.session.width + delta;
    active.width = active.session.resize(clampToBounds(rawWidth, active.session.bounds), rawWidth);
  };

  const finish = (commit: boolean) => {
    const active = drag;
    if (!active) return;
    if (active.frame !== null) cancelAnimationFrame(active.frame);
    // The handle's own window: a thread pop-out is another one.
    const doc = active.target.ownerDocument;
    doc.defaultView?.removeEventListener("blur", interrupt);
    if (commit) flush();
    // Release can synchronously dispatch lostpointercapture.
    drag = null;
    try {
      if (active.target.hasPointerCapture(active.pointerId)) {
        active.target.releasePointerCapture(active.pointerId);
      }
    } catch {}
    doc.body.style.removeProperty("cursor");
    doc.body.style.removeProperty("user-select");
    active.session.cleanup?.(commit);
    if (commit) active.session.finish(active.width, active.moved);
  };

  const interrupt = () => {
    flush();
    finish(!drag?.session.cancelOnInterrupt?.());
  };

  const end = (event: PointerEvent<T>, usePosition: boolean) => {
    const active = drag;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    if (usePosition) {
      active.pendingX = pointerPosition(event, active.session.edge);
      finish(true);
    } else {
      interrupt();
    }
  };

  return {
    ref: (node: T | null) => (node === null ? undefined : () => finish(false)),
    cancel: () => finish(false),
    refresh(bounds?: ResizeBounds) {
      if (!drag) return;
      if (bounds) drag.session.bounds = bounds;
      flush();
    },
    begin(event: PointerEvent<T>, start: (event: PointerEvent<T>) => ResizeSession | null) {
      if (event.button !== 0 || drag) return;
      const session = start(event);
      if (!session) return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        session.cleanup?.(false);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const doc = event.currentTarget.ownerDocument;
      doc.defaultView?.addEventListener("blur", interrupt);
      const startPosition = pointerPosition(event, session.edge);
      drag = {
        session,
        target: event.currentTarget,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        startX: startPosition,
        pendingX: startPosition,
        width: session.width,
        moved: false,
        frame: null,
      };
      doc.body.style.cursor = isVerticalEdge(session.edge) ? "row-resize" : "col-resize";
      doc.body.style.userSelect = "none";
    },
    onPointerMove(event: PointerEvent<T>) {
      const active = drag;
      if (!active || !isPressMove(active, event)) return;
      event.preventDefault();
      active.pendingX = pointerPosition(event, active.session.edge);
      if (Math.abs(active.pendingX - active.startX) > 2) active.moved = true;
      if (active.frame !== null) return;
      active.frame = requestAnimationFrame(() => {
        active.frame = null;
        flush();
      });
    },
    onPointerUp: (event: PointerEvent<T>) => end(event, true),
    onPointerCancel: (event: PointerEvent<T>) => end(event, false),
    onLostPointerCapture: (event: PointerEvent<T>) => end(event, false),
  };
}

/**
 * A pointer drag that resizes along one edge. The session `start` returns owns
 * everything the drag needs, so options read at pointer-down hold for the whole
 * drag. Attach `ref` to the handle so unmounting it abandons the drag.
 */
export function useResizeDrag<T extends HTMLElement>(
  start: (event: PointerEvent<T>) => ResizeSession | null,
) {
  // Created once: `ref` must keep its identity, or a re-render mid-drag would run its cleanup.
  const [drag] = useState(createResizeDrag<T>);
  const { begin, ...rest } = drag;
  return { ...rest, onPointerDown: (event: PointerEvent<T>) => begin(event, start) };
}
