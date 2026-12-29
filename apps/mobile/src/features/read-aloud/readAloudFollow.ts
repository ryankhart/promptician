import { readAloudController } from "./playback";
const scroll = readAloudController.scroll;

/** A vertical span in window coordinates. */
export interface ReadAloudSpan {
  readonly top: number;
  readonly height: number;
}

/** The thread feed read aloud scrolls: its visible area, scroll offset, and a relative scroll. */
export interface ReadAloudFeed {
  readonly measure: (callback: (view: ReadAloudSpan) => void) => void;
  readonly offset: () => number;
  readonly move: (offset: number) => void;
  readonly reducedMotion: boolean;
}

/** Which way the word read lies when it is outside the feed's visible area. */
export type ReadAloudAway = "above" | "below";

/**
 * Where `target`, measured at feed scroll `offset`, lies at feed scroll `now`: outside `view`
 * above or below it, or null while any of it shows.
 */
function readAloudAway(input: {
  readonly target: ReadAloudSpan;
  readonly offset: number;
  readonly now: number;
  readonly view: ReadAloudSpan;
}): ReadAloudAway | null {
  const top = input.target.top - (input.now - input.offset);
  if (top + input.target.height < input.view.top) return "above";
  if (top > input.view.top + input.view.height) return "below";
  return null;
}

let feed: ReadAloudFeed | null = null;
// The last line read and where the feed was scrolled then, so scrolling can tell if it left view.
let lastRead: {
  readonly id: string;
  readonly progress: number;
  readonly target: ReadAloudSpan;
  readonly offset: number;
} | null = null;
let lastView: ReadAloudSpan | null = null;
let away: { readonly id: string; readonly side: ReadAloudAway } | null = null;
const awayListeners = new Set<() => void>();

function updateAway() {
  const side =
    lastRead && lastView && feed
      ? readAloudAway({ ...lastRead, now: feed.offset(), view: lastView })
      : null;
  const next = lastRead && side ? { id: lastRead.id, side } : null;
  if (next?.id === away?.id && next?.side === away?.side) return;
  away = next;
  for (const listener of awayListeners) listener();
}

/** The mounted thread feed; read aloud only reads replies on screen, so there is one. */
export function registerReadAloudFeed(next: ReadAloudFeed) {
  feed = next;
  const unsubscribe = readAloudController.subscribe(() => {
    const state = readAloudController.getSnapshot();
    if (state.status === "idle" || state.status === "error") {
      lastRead = null;
      updateAway();
    } else if (state.status === "playing") track(false);
  });
  return () => {
    unsubscribe();
    if (feed !== next) return;
    scroll.cancel();
    feed = null;
    lastRead = null;
    updateAway();
  };
}

/** The feed scrolled, so the line read may have left or come back into view. */
export function readAloudFeedScrolled() {
  if (lastRead) updateAway();
}

/** The message whose line read is scrolled out of view, and which way it lies, or null. */
export function getReadAloudAway() {
  return away;
}

export function subscribeReadAloudAway(listener: () => void) {
  awayListeners.add(listener);
  return () => {
    awayListeners.delete(listener);
  };
}

function track(force: boolean) {
  if (!feed || !lastRead || !lastView || lastView.height <= 0) return;
  const { target, offset, progress } = lastRead;
  scroll.track(
    {
      offset: feed.offset(),
      center: offset + target.top + target.height / 2 - lastView.top - lastView.height / 2,
      lineHeight: target.height,
      viewHeight: lastView.height,
      progress,
      reducedMotion: feed.reducedMotion,
      move: feed.move,
    },
    force,
  );
}

export function scrollToReadAloud() {
  scroll.resume();
  const current = feed;
  const id = lastRead?.id;
  current?.measure((view) => {
    if (current !== feed || id !== lastRead?.id) return;
    lastView = view;
    track(true);
  });
}

export function markReadAloudUserScroll() {
  if (readAloudController.getSnapshot().id) scroll.interrupt();
}

export function followReadAloud(id: string, target: ReadAloudSpan, progress: number) {
  const current = feed;
  if (!current) return;
  const offset = current.offset();
  current.measure((view) => {
    if (current !== feed || !readAloudController.isReading(id)) return;
    lastRead = { id, target, offset, progress };
    lastView = view;
    track(false);
    updateAway();
  });
}
