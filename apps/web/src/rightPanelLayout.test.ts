import { describe, expect, it } from "vite-plus/test";

import { stackedRightPanelMediaQuery, windowAspectPercent } from "./rightPanelLayout";

describe("stackedRightPanelMediaQuery", () => {
  it("matches windows at least 768 px wide and at most the cut-off shape", () => {
    expect(stackedRightPanelMediaQuery(100)).toBe(
      "(min-width: 768px) and (max-aspect-ratio: 100/100)",
    );
    expect(stackedRightPanelMediaQuery(135)).toBe(
      "(min-width: 768px) and (max-aspect-ratio: 135/100)",
    );
  });
});

describe("windowAspectPercent", () => {
  it("rounds width over height up to a whole percent", () => {
    expect(windowAspectPercent(1146, 1900)).toBe(61);
    expect(windowAspectPercent(1036, 625)).toBe(166);
    expect(windowAspectPercent(1200, 1000)).toBe(120);
  });

  it("shows a window just wider than square above 100%", () => {
    expect(windowAspectPercent(1147, 1146)).toBe(101);
  });
});
