// Custom build: "Catch me up". Where the "since your last visit" marker goes in a chat.
import * as DateTime from "effect/DateTime";

/**
 * The marker for one look at a thread: everything that arrived after `since` and was already
 * there at `openedAt` is new to the person. Rows that arrive while they watch never move it.
 */
export interface CatchUpMarker {
  /** The thread's visit mark when it was opened, or when the window went out of sight. */
  readonly since: string;
  /** When the person opened the thread or came back to it. */
  readonly openedAt: string;
}

/** The person's latest time away from an open thread: ISO times out of sight and back. */
export interface CatchUpAway {
  readonly hiddenAt: string;
  /** Null while still away. */
  readonly returnedAt: string | null;
}

// Rows carry the host's clock and `openedAt` this device's; a row this close after opening
// still counts, so a phone a little behind the host keeps the rows that were there.
const CLOCK_SKEW_MS = 2_000;

/** The marker for a thread just opened; none for a thread never visited. */
export function catchUpMarkerOnOpen(
  lastVisitedAt: string | null | undefined,
  /** ISO time of opening. */
  now: string,
): CatchUpMarker | null {
  if (lastVisitedAt == null || !Number.isFinite(Date.parse(lastVisitedAt))) return null;
  return { since: lastVisitedAt, openedAt: now };
}

/** The window or app's times out of sight, oldest first, as `catchUpOnVisibility` keeps them. */
export type CatchUpTrips = ReadonlyArray<CatchUpAway>;

// Trips kept while none has brought anything; bounds the work each render, and a row delayed
// past ten trips away is rare enough to miss.
const MAX_TRIPS = 10;

/**
 * The marker in effect: the latest time the window went out of sight when something arrived
 * while it was, otherwise `marker`. Worked out from the current rows, so a reply written while
 * away but delivered after the return (a phone reconnecting) still moves it.
 */
export function catchUpMarkerInEffect<T>(
  marker: CatchUpMarker | null,
  trips: CatchUpTrips,
  items: ReadonlyArray<T>,
  createdAt: (item: T) => string | null | undefined,
): CatchUpMarker | null {
  for (let index = trips.length - 1; index >= 0; index--) {
    const trip = trips[index] as CatchUpAway;
    if (trip.returnedAt === null) continue;
    const back: CatchUpMarker = { since: trip.hiddenAt, openedAt: trip.returnedAt };
    if (catchUpMarkerIndex(items, createdAt, back) !== -1) return back;
  }
  return marker;
}

/**
 * The marker and trips once the window goes out of sight or comes back. Going out of sight
 * settles the marker then in effect and starts a trip; repeated events give back `current`.
 */
export function catchUpOnVisibility<
  S extends { readonly marker: CatchUpMarker | null; readonly trips: CatchUpTrips },
  T,
>(
  current: S,
  input: {
    readonly visible: boolean;
    /** ISO time of the change. */
    readonly now: string;
    readonly items: ReadonlyArray<T>;
    readonly createdAt: (item: T) => string | null | undefined;
  },
): S {
  const last = current.trips.at(-1);
  const away = last !== undefined && last.returnedAt === null;
  if (input.visible) {
    if (!away) return current;
    return {
      ...current,
      trips: [...current.trips.slice(0, -1), { ...last, returnedAt: input.now }],
    };
  }
  if (away) return current;
  const marker = catchUpMarkerInEffect(current.marker, current.trips, input.items, input.createdAt);
  // Trips up to the one that set the marker are settled; later ones may still get late rows.
  const settled =
    marker === current.marker
      ? 0
      : current.trips.findLastIndex((trip) => trip.hiddenAt === marker?.since) + 1;
  const trips = [...current.trips.slice(settled), { hiddenAt: input.now, returnedAt: null }];
  return { ...current, marker, trips: trips.slice(-MAX_TRIPS) };
}

/** What the brief covers: written after the mark and by the time the thread was opened. */
export function catchUpBriefRange(marker: CatchUpMarker): {
  readonly since: string;
  readonly until: string;
} {
  const untilMs = Date.parse(marker.openedAt) + CLOCK_SKEW_MS;
  return { since: marker.since, until: DateTime.formatIso(DateTime.makeUnsafe(untilMs)) };
}

/** The index of the first item new to the person, before which the marker goes; -1 for none. */
export function catchUpMarkerIndex<T>(
  items: ReadonlyArray<T>,
  createdAt: (item: T) => string | null | undefined,
  marker: CatchUpMarker | null,
): number {
  if (marker === null) return -1;
  const sinceMs = Date.parse(marker.since);
  const openedMs = Date.parse(marker.openedAt) + CLOCK_SKEW_MS;
  for (let index = 0; index < items.length; index++) {
    const item = items[index] as T;
    const at = createdAt(item);
    const atMs = at == null ? NaN : Date.parse(at);
    if (!Number.isFinite(atMs) || atMs <= sinceMs) continue;
    // The first row after the mark arrived once the thread was open: nothing was new.
    return atMs <= openedMs ? index : -1;
  }
  return -1;
}

const BULLET = /^\s*[-*•]\s+/;

/** The brief's lines, bullets marked and their "- " dropped, with keys stable per text. */
export function catchUpBriefLines(
  brief: string,
): ReadonlyArray<{ readonly key: string; readonly text: string; readonly bullet: boolean }> {
  return brief
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line, position) => ({
      key: `${position}:${line}`,
      text: line.replace(BULLET, ""),
      bullet: BULLET.test(line),
    }));
}
