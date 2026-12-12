import { describe, expect, it } from "vite-plus/test";

import {
  catchUpBriefRange,
  catchUpMarkerInEffect,
  catchUpMarkerIndex,
  catchUpMarkerOnOpen,
  catchUpOnVisibility,
  type CatchUpMarker,
  type CatchUpTrips,
} from "./catchUp.ts";

const rows = [
  { id: "prompt", createdAt: "2026-12-11T10:00:00.000Z" },
  { id: "reply", createdAt: "2026-12-11T10:05:00.000Z" },
  { id: "working", createdAt: null },
  { id: "later reply", createdAt: "2026-12-11T11:30:00.000Z" },
  { id: "last reply", createdAt: "2026-12-11T11:45:00.000Z" },
];
const createdAt = (row: (typeof rows)[number]) => row.createdAt;
const marker = (since: string, openedAt: string): CatchUpMarker => ({ since, openedAt });

describe("catchUpMarkerIndex", () => {
  it("goes before the first row that arrived after the last visit", () => {
    expect(
      catchUpMarkerIndex(
        rows,
        createdAt,
        marker("2026-12-11T10:06:00.000Z", "2026-12-11T12:00:00.000Z"),
      ),
    ).toBe(3);
  });

  it("shows nothing when nothing arrived since the visit", () => {
    expect(
      catchUpMarkerIndex(
        rows,
        createdAt,
        marker("2026-12-11T11:50:00.000Z", "2026-12-11T12:00:00.000Z"),
      ),
    ).toBe(-1);
  });

  it("never marks a row that arrived while the thread was open, such as a prompt sent now", () => {
    expect(
      catchUpMarkerIndex(
        rows,
        createdAt,
        marker("2026-12-11T10:06:00.000Z", "2026-12-11T11:00:00.000Z"),
      ),
    ).toBe(-1);
  });

  it("shows nothing without a marker", () => {
    expect(catchUpMarkerIndex(rows, createdAt, null)).toBe(-1);
  });
});

describe("catchUpMarkerOnOpen", () => {
  it("needs a visit mark", () => {
    const now = "2026-12-11T12:00:00.000Z";
    expect(catchUpMarkerOnOpen(null, now)).toBeNull();
    expect(catchUpMarkerOnOpen(undefined, now)).toBeNull();
    expect(catchUpMarkerOnOpen("2026-12-11T10:06:00.000Z", now)).toEqual(
      marker("2026-12-11T10:06:00.000Z", "2026-12-11T12:00:00.000Z"),
    );
  });
});

describe("catchUpMarkerInEffect", () => {
  const current = marker("2026-12-11T09:00:00.000Z", "2026-12-11T09:30:00.000Z");
  const away = [{ hiddenAt: "2026-12-11T11:00:00.000Z", returnedAt: "2026-12-11T12:00:00.000Z" }];

  it("moves to when the window went out of sight once something arrived meanwhile", () => {
    expect(catchUpMarkerInEffect(current, away, rows, createdAt)).toEqual(
      marker("2026-12-11T11:00:00.000Z", "2026-12-11T12:00:00.000Z"),
    );
  });

  it("moves when the reply written while away is delivered after the return", () => {
    const beforeDelivery = rows.slice(0, 3);
    expect(catchUpMarkerInEffect(current, away, beforeDelivery, createdAt)).toBe(current);
    expect(catchUpMarkerInEffect(current, away, rows, createdAt)).toEqual(
      marker("2026-12-11T11:00:00.000Z", "2026-12-11T12:00:00.000Z"),
    );
  });

  it("keeps the current marker when nothing arrived while away, or while still away", () => {
    const quiet = [
      { hiddenAt: "2026-12-11T11:50:00.000Z", returnedAt: "2026-12-11T12:00:00.000Z" },
    ];
    expect(catchUpMarkerInEffect(current, quiet, rows, createdAt)).toBe(current);
    expect(
      catchUpMarkerInEffect(current, [{ ...away[0]!, returnedAt: null }], rows, createdAt),
    ).toBe(current);
  });
});

describe("catchUpOnVisibility", () => {
  const opened = {
    marker: marker("2026-12-11T09:00:00.000Z", "2026-12-11T09:30:00.000Z"),
    trips: [] as CatchUpTrips,
  };
  const change = (visible: boolean, now: string) => ({ visible, now, items: rows, createdAt });

  it("keeps the marker of an earlier time away when a later one brought nothing new", () => {
    const first = catchUpOnVisibility(opened, change(false, "2026-12-11T11:00:00.000Z"));
    expect(catchUpOnVisibility(first, change(false, "2026-12-11T11:10:00.000Z"))).toBe(first);
    const back = catchUpOnVisibility(first, change(true, "2026-12-11T12:00:00.000Z"));
    const quietAway = catchUpOnVisibility(back, change(false, "2026-12-11T12:10:00.000Z"));
    const backAgain = catchUpOnVisibility(quietAway, change(true, "2026-12-11T12:20:00.000Z"));
    expect(catchUpMarkerInEffect(backAgain.marker, backAgain.trips, rows, createdAt)).toEqual(
      marker("2026-12-11T11:00:00.000Z", "2026-12-11T12:00:00.000Z"),
    );
  });

  it("still moves for a reply from an earlier trip delivered after a later one", () => {
    const early = rows.slice(0, 3);
    const change = (visible: boolean, now: string, items = early) => ({
      visible,
      now,
      items,
      createdAt,
    });
    let state = catchUpOnVisibility(opened, change(false, "2026-12-11T11:00:00.000Z"));
    state = catchUpOnVisibility(state, change(true, "2026-12-11T12:00:00.000Z"));
    state = catchUpOnVisibility(state, change(false, "2026-12-11T12:01:00.000Z"));
    state = catchUpOnVisibility(state, change(true, "2026-12-11T12:30:00.000Z"));
    expect(catchUpMarkerInEffect(state.marker, state.trips, rows, createdAt)).toEqual(
      marker("2026-12-11T11:00:00.000Z", "2026-12-11T12:00:00.000Z"),
    );
  });
});

describe("catchUpBriefRange", () => {
  it("covers from the mark to just after opening", () => {
    expect(
      catchUpBriefRange(marker("2026-12-11T10:00:00.000Z", "2026-12-11T12:00:00.000Z")),
    ).toEqual({ since: "2026-12-11T10:00:00.000Z", until: "2026-12-11T12:00:02.000Z" });
  });
});
